### PR Commit Title Conventions

PR titles should follow [conventional commit standards](https://www.conventionalcommits.org/en/v1.0.0/).

#### Commit Types

- `feat(<optional scope>)`: New features (minimum minor release)
- `fix(<optional scope>)`: Bug fixes (minimum patch release)
- `perf(<optional scope>)`: Performance improvement
- `docs(<optional scope>)`: Documentation updates
- `test(<optional scope>)`: Test updates
- `refactor(<optional scope>)`: Code change that neither fixes a bug nor adds a feature
- `style(<optional scope>)`: Code style changes (e.g. formatting, commas, semi-colons)
- `build(<optional scope>)`: Changes that affect the build system or external dependencies (e.g. Yarn, Npm)
- `ci(<optional scope>)`: Changes to our CI configuration files and scripts
- `chore(<optional scope>)`: Other changes that don't modify src or test files
- `revert(<optional scope>)`: Revert commit

### Java SDK releases

The private SDK Publisher runs [Java’s reusable workflow](.github/workflows/publisher-release.yml) at a reviewed commit. The publisher authorizes one revision. Java owns versioning, the rebuild after merge, signing and release reservations. The workflow loads the publisher’s versioned `api/v1.mjs` at the private caller commit for PRs, records and Maven Central delivery. It releases stable `com.amplitude:java-sdk` versions from protected `main`.

1. Dispatch `amplitude-java.yml` on private publisher `main` with `mode=dry-run` and the full Java `main` tip as `source_sha`. Check the JDK 11 build and `candidate.json`. The [planner](scripts/plan.mjs) uses semantic-release plugins and the [version updater](scripts/update-release-version.js). Stop on `no-release`.
2. Dispatch `prepare` with the same SHA. Save the run ID and PR number. Leave auto-merge off. After saving the plan, the prepare job marks the PR ready and posts `SDK Publisher / Prepared` on its head. Wait for the private run to finish successfully.
3. Review the signed commit. Only `CHANGELOG.md`, `gradle.properties` and `Constants.java` should change. Squash-merge after approval and required checks. If preparation failed or `main` moved, close the PR and prepare again.
4. Dispatch `amplitude-java.yml` again on private `main` with `mode=publish` and the merged PR number as `release_pr`. The gate resolves the preparation run and merge commit. Optionally supply `prepare_run_id` as a cross-check.
5. The workflow verifies the merged tree and parent against the plan and rebuilds at the approved version. Gradle signs the files. The shared `mavenCentralV1` helper submits those exact bytes through the [Central Portal API](https://central.sonatype.org/publish/publish-portal-api/). The [release script](scripts/release.mjs) reserves the protected tag before upload and creates the GitHub Release after Central verification.

Require **Validate Java release PR source** on `main`. For release PRs this check verifies the latest preparation status from the bot identified by the repository variable `SDK_PUBLISHER_PREPARE_BOT_ID` (numeric user ID). It matches the exact head, PR number and preparation run. Leave the raw status off the branch-wide required list. Ordinary PRs skip the status lookup.

#### Recovery

Use a fresh dispatch with the same PR number and prepare run ID. Check the private queue, previous attempts and Central Portal first. Never move a release tag.

- **No tag or submission.** After confirming both are absent, use `publish`.
- **Tag reserved.** Choose `recover` with `receipt_run_id` set to `run` in the annotated tag. Leave `confirm_upload` empty to verify Central and finish the GitHub Release without another upload. This works after CI artifacts expire.
- **Retry.** Use the original signed files and supply the latest upload attempt’s run ID as `confirm_upload`. The publisher requires a matching failed deployment or a recorded HTTP 401 or 403 from the upload. Correct Portal access before retrying a rejection. If the tag was reserved before any upload attempt, use `initial-<receipt_run_id>`. An unknown result or Maven 404 alone cannot authorize a retry.
- **Conflicting, partial or missing evidence.** Stop and reconcile with the release owner before proceeding.
