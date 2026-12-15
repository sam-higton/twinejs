#!/usr/bin/env bash
#
# Creates or updates the AWS resources for a private copy of the Twine web
# app. Safe to run again whenever the template or the sign-in function changes.
#
#   infra/aws/deploy.sh twine.example.com
#
# The domain must belong to a Route 53 hosted zone in the AWS account you're
# signed in to. Everything is created in us-east-1, which is where CloudFront
# needs its certificate to be.

set -euo pipefail

domain="${1:?Usage: deploy.sh <domain name>, e.g. twine.example.com}"
stack="${TWINE_STACK_NAME:-twine-web}"
branch="${TWINE_DEPLOY_BRANCH:-develop}"
here="$(cd "$(dirname "$0")" && pwd)"

export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION=us-east-1

# Find the hosted zone the domain belongs to, by trying the domain itself and
# then each parent domain.

zone_id=""
candidate="$domain"

while [[ "$candidate" == *.* ]]; do
	zone_id="$(aws route53 list-hosted-zones-by-name \
		--dns-name "$candidate." --max-items 1 \
		--query "HostedZones[?Name=='$candidate.' && Config.PrivateZone==\`false\`] | [0].Id" \
		--output text)"

	if [[ -n "$zone_id" && "$zone_id" != "None" ]]; then
		break
	fi

	zone_id=""
	candidate="${candidate#*.}"
done

if [[ -z "$zone_id" ]]; then
	echo "Couldn't find a Route 53 hosted zone for $domain in this AWS account." >&2
	exit 1
fi

zone_id="${zone_id#/hostedzone/}"

# A hosted zone only matters if the domain's nameservers point at it. If they
# point somewhere else, nothing this stack adds to the zone is visible, and the
# certificate will wait forever to be validated.

if command -v dig >/dev/null 2>&1; then
	zone_servers="$(aws route53 get-hosted-zone --id "$zone_id" \
		--query 'DelegationSet.NameServers' --output text | tr '\t' '\n' | sort)"
	live_servers="$(dig +short NS "$candidate" | sed 's/\.$//' | sort)"

	if [[ -n "$live_servers" && "$zone_servers" != "$live_servers" ]]; then
		cat >&2 <<WARNING

WARNING: $candidate isn't served by this Route 53 hosted zone. Its nameservers are:
$(printf '%s\n' "$live_servers" | sed 's/^/  /')
Records have to be added by hand wherever its DNS is hosted, or this will wait
indefinitely. See "If your DNS is hosted somewhere else" in infra/aws/README.md.

WARNING
	fi
fi

# Work out which GitHub repository may deploy: the one this checkout's origin
# points at, unless told otherwise.

repository="${TWINE_GITHUB_REPOSITORY:-}"

if [[ -z "$repository" ]]; then
	origin="$(git -C "$here" remote get-url origin)"
	repository="$(printf '%s' "$origin" | sed -E 's#^(https://github\.com/|git@github\.com:)##; s#\.git$##')"
fi

if [[ ! "$repository" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
	echo "Couldn't work out the GitHub repository (got '$repository'). Set TWINE_GITHUB_REPOSITORY=owner/name." >&2
	exit 1
fi

# An account can only have one GitHub OIDC provider. Create ours only if
# there isn't one already, and keep it if this stack made it.

create_oidc=true

if aws cloudformation describe-stack-resource --stack-name "$stack" \
	--logical-resource-id GitHubOidcProvider >/dev/null 2>&1; then
	create_oidc=true
elif aws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn' \
	--output text | grep -q 'oidc-provider/token.actions.githubusercontent.com'; then
	create_oidc=false
fi

# A stack whose very first creation failed can't be updated, only replaced.

status="$(aws cloudformation describe-stacks --stack-name "$stack" \
	--query 'Stacks[0].StackStatus' --output text 2>/dev/null || true)"

if [[ "$status" == "ROLLBACK_COMPLETE" ]]; then
	echo "Removing the remains of a failed first attempt..."
	aws cloudformation delete-stack --stack-name "$stack"
	aws cloudformation wait stack-delete-complete --stack-name "$stack"
fi

# Put the sign-in function's code into the template.

rendered="$(mktemp -t twine-template.XXXXXX)"
# GitHub identifies a workflow run by the numeric IDs of the repository and its
# owner as well as their names, so the role that deploys has to name them too.

owner_id="${TWINE_GITHUB_OWNER_ID:-}"
repository_id="${TWINE_GITHUB_REPOSITORY_ID:-}"

if [[ -z "$owner_id" || -z "$repository_id" ]]; then
	ids="$(curl -fsS "https://api.github.com/repos/$repository" 2>/dev/null |
		node -e '
			let text = "";
			process.stdin.on("data", chunk => (text += chunk));
			process.stdin.on("end", () => {
				const repo = JSON.parse(text);
				console.log(repo.owner.id + " " + repo.id);
			});
		' 2>/dev/null || true)"
	owner_id="${ids%% *}"
	repository_id="${ids##* }"
fi

if [[ ! "$owner_id" =~ ^[0-9]+$ || ! "$repository_id" =~ ^[0-9]+$ ]]; then
	cat >&2 <<MESSAGE
Couldn't look up the numeric IDs of $repository on GitHub (is it private?).
Set TWINE_GITHUB_OWNER_ID and TWINE_GITHUB_REPOSITORY_ID. You can find them with:
  gh api repos/$repository --jq '.owner.id, .id'
MESSAGE
	exit 1
fi

trap 'rm -f "$rendered"' EXIT
node "$here/render-template.mjs" > "$rendered"

echo "Deploying stack '$stack' for $domain (zone $zone_id, deploys from $repository@$branch)."
echo "The first run takes several minutes while the certificate and distribution are created."

aws cloudformation deploy \
	--stack-name "$stack" \
	--template-file "$rendered" \
	--capabilities CAPABILITY_IAM \
	--no-fail-on-empty-changeset \
	--parameter-overrides \
		"DomainName=$domain" \
		"HostedZoneId=$zone_id" \
		"GitHubRepository=$repository" \
		"GitHubOwnerId=$owner_id" \
		"GitHubRepositoryId=$repository_id" \
		"GitHubBranch=$branch" \
		"CreateGitHubOidcProvider=$create_oidc"

aws cloudformation describe-stacks --stack-name "$stack" \
	--query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
