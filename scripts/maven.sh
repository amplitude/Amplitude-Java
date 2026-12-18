#!/usr/bin/env bash
# Only run Gradle from the reviewed tooling checkout. The build contributes three JARs.
set -euo pipefail
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
build=tooling/src/main/build
name=java-sdk-$VERSION
files=("$name.jar" "$name-sources.jar" "$name-javadoc.jar" "$name.pom" "$name.module")
targets=("libs/main-$VERSION.jar" "libs/main-$VERSION-sources.jar" "libs/main-$VERSION-javadoc.jar"
       publications/maven/pom-default.xml publications/maven/module.json)
gradle=(./gradlew --no-daemon --no-build-cache --no-configuration-cache "-PVERSION_NAME=$VERSION"
      -x :main:jar -x :main:sourcesJar -x :main:plainJavadocJar)

mkdir -p "$build/libs"
entries=(com/amplitude/Amplitude.class com/amplitude/Amplitude.java index.html)
for i in 0 1 2; do
  jar=jars/${targets[i]##*/}
  unzip -tqq "$jar"
  unzip -Z1 "$jar" | grep -Fx "${entries[i]}"
  cp "$jar" "$build/${targets[i]}"
done
key=$ORG_GRADLE_PROJECT_signingInMemoryKey
if [[ "$key" != '-----BEGIN PGP PRIVATE KEY BLOCK-----'* ]]; then
  ORG_GRADLE_PROJECT_signingInMemoryKey=$(base64 -d <<< "$key")
fi
repo="$PWD/repository"
(cd tooling && "${gradle[@]}" -PmavenCentralPublishing=false "-Dmaven.repo.local=$repo" :main:publishToMavenLocal)
mv "$repo/com/amplitude/java-sdk/$VERSION" signed
export GNUPGHOME
GNUPGHOME=$(mktemp -d)
trap 'rm -rf "$GNUPGHOME"' EXIT
[[ "$FINGERPRINT" =~ ^[0-9A-Fa-f]{40}$ ]]
gpg --batch --import <<< "$ORG_GRADLE_PROJECT_signingInMemoryKey"
for file in "${files[@]}"; do
  gpg --batch --status-fd 1 --verify "signed/$file.asc" "signed/$file" |
    grep -F "[GNUPG:] VALIDSIG ${FINGERPRINT^^} "
done
(cd signed && sha256sum "${files[@]}" "${files[@]/%/.asc}") > signed/SHA256SUMS
echo "digest=$(sha256sum signed/SHA256SUMS | cut -d' ' -f1)" >> "$GITHUB_OUTPUT"
