const {readFile, writeFile} = require("node:fs/promises");
const {join} = require("node:path");

module.exports.prepare = async function (_, {cwd, nextRelease: {version}}) {
  const files = [
    {
      file: "gradle.properties",
      pattern: /^(VERSION_NAME=)[^\r\n]+/gm,
    },
    {
      file: "src/main/java/com/amplitude/Constants.java",
      pattern: /^([ \t]*String SDK_VERSION = ")[^"\r\n]+(?=";)/gm,
    },
  ];

  // Validate both version declarations before writing either file.
  const updates = await Promise.all(files.map(async ({file, pattern}) => {
    const path = join(cwd, file);
    const content = await readFile(path, "utf8");
    if (Array.from(content.matchAll(pattern)).length !== 1) {
      throw new Error(`Expected one release version declaration in ${file}`);
    }
    return {path, updated: content.replace(pattern, (_, prefix) => prefix + version)};
  }));

  await Promise.all(updates.map(({path, updated}) => writeFile(path, updated, "utf8")));
};
