# Branch protection — require the QA gate on `main`

Goal: a push or pull request can only land on `main` after the
`QA gate` job (`.github/workflows/ci.yml`, which runs
`npm run qa -- --lighthouse`) succeeds.

Two equivalent ways, pick one. Option A takes about a minute.

## Option A — Settings page (recommended)

1. Open <https://github.com/ssiweifnag/archcore/settings/branches>.
2. Under **Branch protection rules**, click **Add rule** (or edit the
   existing `main` rule if one is already listed).
3. Fill in:
   - **Branch name pattern:** `main`
   - ✅ **Require status checks to pass before merging**
     - Search for **`QA gate`** and select it (the check name comes from
       the job name in `.github/workflows/ci.yml`; if it does not appear,
       open a trivial pull request once so GitHub registers the check,
       then come back).
     - ✅ **Require branches to be up to date before merging** (optional
       but recommended — prevents stale-success merges).
   - ✅ **Require a pull request before merging** (recommended; with
     this on, direct pushes to `main` are also blocked unless you tick
     an bypass option).
   - Optional: **Do not allow bypassing the above settings** — this
     even stops repository admins (you) from pushing around the gate.
     Leave it **off** while you are the only maintainer if you want an
     emergency escape hatch; turn it on once the workflow is trusted.
4. Click **Create** / **Save changes**.

Notes:

- After enabling the rule, the red **Required** label next to
  `QA gate` in the checks list confirms it took effect.
- Direct pushes to `main` will be rejected with
  `Changes must be made through a pull request` when the PR
  requirement is on. That is intended.
- The gate runs on every push and PR anyway, so CI feedback appears
  on the commit or PR within about two minutes.

## Option B — REST API (with your own token)

Create a fine-grained token with **Administration: Read and write**
for this repository
(Settings → Developer settings → Fine-grained tokens), then run:

```bash
TOKEN=ghp_xxx   # your token; do not commit it

curl -s -X PUT \
  -H "Authorization: Bearer $TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/ssiweifnag/archcore/branches/main/protection \
  -d '{
    "required_status_checks": {
      "strict": true,
      "contexts": ["QA gate"]
    },
    "enforce_admins": false,
    "required_pull_request_reviews": null,
    "restrictions": null,
    "allow_force_pushes": false,
    "allow_deletions": false
  }'
```

Notes:

- `required_pull_request_reviews: null` keeps “PR required” **off**;
  set a reviews object if you also want approvals.
- `enforce_admins: false` lets repo admins bypass (the same escape
  hatch as Option A). Set it to `true` to block even admins.
- Verify afterwards:

```bash
curl -s -H "Authorization: Bearer $TOKEN" \
  https://api.github.com/repos/ssiweifnag/archcore/branches/main/protection \
  | grep -A3 required_status_checks
```

## How to confirm it works

1. Open <https://github.com/ssiweifnag/archcore/actions> and confirm
   the latest `QA gate` run is green.
2. Try a trivial change on a throwaway branch with a deliberately
   broken commit (for example, add a syntax error), open a PR (or,
   with the PR requirement off, push it), and watch the merge button /
   push get blocked with a “failed checks” message.
3. Discard the test branch; the rule stays.

## Troubleshooting

- **`QA gate` is not offered in the status-check search box.**
  The check is registered only after the workflow has run at least
  once. Trigger any push (or a draft PR), wait for the run to appear
  under Actions, then retry.
- **“Status check required” but the check never reports.**
  Look at the Actions tab: the run may have been cancelled by the
  `concurrency` group (a newer push superseded it) — push again, or
  re-run the workflow from the Actions page.
- **The gate fails intermittently on `smoke-site`.**
  That suite queries the live open-meteo API; an outage or rate limit
  turns the check red. Re-run the workflow; the code is not at fault.
  If it becomes frequent, exclude `tests/smoke-site.mjs` from the CI
  run or point `ARCHCORE_WEATHER_URL` at a local stub.
- **You locked yourself out.** Repository owners can always edit or
  delete the rule on the same Settings → Branches page.
