const esbuild = require("esbuild");

const watch = process.argv.includes("--watch");

const ctx = esbuild.context({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node18",
  outfile: "dist/index.js",
  format: "cjs",
  sourcemap: true,
  banner: {
    js: "#!/usr/bin/env node",
  },
  external: [],
});

ctx.then(async (context) => {
  if (watch) {
    await context.watch();
    console.log("Watching for changes...");
  } else {
    await context.rebuild();
    await context.dispose();
    console.log("Build complete: dist/index.js");
  }
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
