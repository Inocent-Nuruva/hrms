const { spawnSync } = require("node:child_process");

const cli = require.resolve("@playwright/test/cli");
const shardCount = 2;
const sweepTag = "@ui-sweep";
const fixtureTests = "@live-fixture|full-app\\.spec\\.ts|leave-engine\\.spec\\.ts|module8-phase9\\.spec\\.ts|letters-live\\.spec\\.ts";

function discover(filters = []) {
  const args = [cli, "test", "--list", "--reporter=json", ...filters];
  const result = spawnSync(process.execPath, args, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw result.error ?? new Error(result.stderr || result.stdout || "Playwright discovery failed");
  }
  const report = JSON.parse(result.stdout);
  const found = [];
  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) found.push(`${spec.id}:${test.projectId}`);
    }
    for (const child of suite.suites ?? []) visit(child);
  }
  for (const suite of report.suites) visit(suite);
  return found;
}

const [mode, shard] = process.argv.slice(2);
const browserShard = (number) => [`--shard=${number}/${shardCount}`, "--grep-invert", `${sweepTag}|${fixtureTests}`];
if (mode === "verify") {
  const all = discover();
  const shards = Array.from({ length: shardCount }, (_, index) => discover(browserShard(index + 1)));
  const sweep = discover(["--grep", sweepTag]);
  const fixtures = discover(["--grep", fixtureTests]);
  const assigned = [...shards.flat(), ...sweep, ...fixtures];
  const assignedIds = new Set(assigned);
  if (shards.some((tests) => !tests.length) || assignedIds.size !== assigned.length ||
      assigned.length !== all.length || all.some((id) => !assignedIds.has(id))) {
    throw new Error("Browser shards are empty, overlap, or omit discovered tests");
  }
  console.log(`Browser coverage verified: ${shards.map((tests) => tests.length).join(" + ")} regression tests, ${sweep.length} UI sweep tests, ${fixtures.length} database-fixture tests`);
} else if (mode === "run" && ["1", "2", "sweep", "fixtures"].includes(shard)) {
  const filters = shard === "sweep" ? ["--grep", sweepTag, "--fully-parallel", "--workers=4"]
    : shard === "fixtures" ? ["--grep", fixtureTests] : browserShard(shard);
  const result = spawnSync(process.execPath, [cli, "test", ...filters], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  throw new Error("Expected verify or run <1|2|sweep|fixtures>");
}
