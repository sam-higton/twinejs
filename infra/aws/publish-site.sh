#!/usr/bin/env bash
#
# Uploads a build of the web app (made with `npm run build:web:hosted`) to the
# site bucket. Used by the deploy workflow, and can be run by hand:
#
#   infra/aws/publish-site.sh
#
# The bucket and distribution come from TWINE_SITE_BUCKET and
# TWINE_DISTRIBUTION_ID if they're set, and otherwise from the stack.

set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
build="${TWINE_BUILD_DIR:-$here/../../dist/web}"
stack="${TWINE_STACK_NAME:-twine-web}"
bucket="${TWINE_SITE_BUCKET:-}"
distribution="${TWINE_DISTRIBUTION_ID:-}"

output() {
	aws cloudformation describe-stacks --region us-east-1 --stack-name "$stack" \
		--query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}

[[ -n "$bucket" ]] || bucket="$(output SiteBucketName)"
[[ -n "$distribution" ]] || distribution="$(output DistributionId)"

if [[ ! -f "$build/index.html" ]]; then
	echo "There's no build at $build. Run 'npm run build:web:hosted' first." >&2
	exit 1
fi

# A hosted build says that it's one. If this doesn't, it's the ordinary web
# build, which would keep its data in the browser instead.

if [[ ! -f "$build/hosted-build.txt" ]]; then
	echo "$build isn't a hosted build. Run 'npm run build:web:hosted'." >&2
	exit 1
fi

cp "$here/login.html" "$build/login.html"

# Files under assets/ have a hash of their contents in their names, so they
# can be cached forever. Everything else is checked for changes on each use,
# including the service worker (sw.js) that lets the app load offline: a
# browser that has the app keeps using its own copy until it sees a new one.
# New assets go up before the pages that refer to them, and old ones are
# removed last.

aws s3 sync "$build/assets" "s3://$bucket/assets" \
	--cache-control 'public, max-age=31536000, immutable' --no-progress
aws s3 sync "$build" "s3://$bucket" --exclude 'assets/*' --delete \
	--cache-control 'no-cache' --no-progress
aws s3 sync "$build/assets" "s3://$bucket/assets" --delete \
	--cache-control 'public, max-age=31536000, immutable' --no-progress

aws cloudfront create-invalidation --distribution-id "$distribution" \
	--paths '/' '/index.html' '/login.html' '/sw.js' '/registerSW.js' --query 'Invalidation.Id' --output text

echo "Published to s3://$bucket."
