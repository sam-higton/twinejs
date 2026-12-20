# Hosting a private copy of the Twine web app on AWS

This folder sets up a copy of the web app that only you can sign in to, and
that keeps your stories online instead of in each browser. It uses CloudFront
and S3 only -- no servers -- so it costs next to nothing to run for one person.

```
your domain (Route 53, ACM certificate)
        |
   CloudFront -- auth-function.js checks every request for a session
        |-- /*            -> "site" bucket: the app and login.html
        |-- /data/*       -> "data" bucket: stories/<name>.twee, prefs.json, ...
        |-- /published/*  -> "data" bucket, published/ folder (public, read-only)
        `-- /resources/*  -> "data" bucket, resources/ folder (public, read-only)
```

Both buckets are private; only CloudFront can read or write them. The data
bucket keeps old versions of every file for 90 days.

## What's public

Everything needs you to be signed in, except two folders of the data bucket
that anyone can read:

- `/published/<name>` is a story you've published with Build > Publish to
  Site. Unpublish takes it down again.
- `/resources/<story IFID>/<file>` is an image, script or other file you've
  uploaded in a story's Resources window, for the story to load.

They can only be read this way. Putting files there, or removing them, goes
through `/data/` like everything else, so needs you to be signed in.

Nothing is cached for more than a second, and browsers are told to check for a
new version every time, so publishing again or replacing a resource shows up
right away with nothing to invalidate.

Published stories and resources are served from the same site as the app
itself, so only publish stories and upload scripts that you trust: a script in
one runs with the same standing in your browser as the app does.

## Working offline

Once you've opened the app in a browser while signed in, that browser can
open it again without a connection:

- The app itself is kept by a service worker, so the page loads.
- Your stories and preferences are kept in the browser's own storage, as they
  were when last loaded, along with any changes that haven't been saved online
  yet.

Changes you make offline are saved online when the connection comes back,
whether or not you've closed the app in between. If a story was also changed
somewhere else in the meantime, you're asked which version to keep, the same
as when two computers edit a story at once. Publishing and Resources need a
connection.

The offline copy can be read by anyone who can use that browser, signed in or
not. Signing out removes it, so sign out on a computer you share.

## Using the desktop app with the site

The desktop app asks how you want to use it the first time it opens:

- **Sign in to a Twine site** shows this site in the app's window. Type the
  site's address, then sign in as you would in a browser. Everything works as
  it does in a browser, including working offline.
- **Use standalone** keeps stories in files on the computer, the way the
  desktop app always has. Nothing is kept online.

The choice is remembered. To change it, choose _Use a Twine Site or
Standalone..._ from the app menu. The two keep separate libraries; use
Library > Archive and Library > Import to move stories between them.

When it shows a site, the app treats it as an ordinary web page: the site
can't reach files on the computer, and links to anywhere else open in your
browser. The address must use HTTPS, except for a copy of the site running on
your own computer.

## Setting up

You need the AWS CLI signed in to an account with a Route 53 hosted zone for
your domain.

1. Create everything (takes several minutes the first time):

   ```
   infra/aws/deploy.sh twine.example.com
   ```

   **If your DNS is hosted somewhere else.** Having a Route 53 hosted zone for
   your domain isn't enough: the domain's nameservers have to point at it. If
   they don't, `deploy.sh` warns you, and you need to add two records by hand
   wherever your DNS is hosted:

   - While `deploy.sh` is waiting, a CNAME that proves you own the domain, so
     the certificate can be issued. Find it with:

     ```
     aws acm list-certificates --region us-east-1
     aws acm describe-certificate --region us-east-1 --certificate-arn <arn> \
       --query 'Certificate.DomainValidationOptions[0].ResourceRecord'
     ```

   - Once it finishes, a CNAME from your domain to the distribution's own
     address (`aws cloudfront get-distribution --id <DistributionId> --query
Distribution.DomainName`).

2. Choose a user name and password. It asks without showing the password:

   ```
   node infra/aws/set-credentials.mjs
   ```

   Use a long password that you don't use anywhere else. Nothing limits how
   often someone can try to sign in.

3. Let GitHub deploy the app. In the repository's settings, under Secrets and
   variables > Actions > Variables, add these from the output of step 1:

   | Variable                | Output           |
   | ----------------------- | ---------------- |
   | `AWS_DEPLOY_ROLE_ARN`   | `DeployRoleArn`  |
   | `TWINE_SITE_BUCKET`     | `SiteBucketName` |
   | `TWINE_DISTRIBUTION_ID` | `DistributionId` |

   From then on, every push to `develop` builds and publishes the app
   (`.github/workflows/deploy-web.yml`). The role GitHub uses can only replace
   the app's files. It can't reach your stories.

To publish by hand instead: `npm run build:web:hosted`, then
`infra/aws/publish-site.sh`.

## Day to day

- **Change the password:** run `set-credentials.mjs` again. Every browser is
  signed out.
- **Change the sign-in function or the template:** run `deploy.sh` again.
- **Get a file back:** the data bucket is versioned. Use the S3 console's "Show
  versions" to restore an overwritten or deleted story.
- **Work on the hosted app locally:** `npm run start:hosted` runs it against a
  stand-in for the data bucket in `.hosted-dev-data/`, with no AWS involved.

## How sign-in works

`login.html` turns the password into a key with a deliberately slow function
(PBKDF2) and sends that. `auth-function.js` compares a salted hash of the key
with the one in a CloudFront KeyValueStore, then sets a cookie that's good for
30 days: an expiry time signed with a secret from the same store. The password
is never sent or stored.

Tests: `node --test infra/aws/auth-function.test.mjs`.

## Removing it

Delete the `twine-web` CloudFormation stack in `us-east-1`. The data bucket is
deliberately left behind with your stories in it; delete it yourself once
you've saved what you want to keep.
