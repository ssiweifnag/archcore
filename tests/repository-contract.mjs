import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createJsonRepository } from "../lib/repositories/json.mjs";

const directory = await fs.mkdtemp(path.join(os.tmpdir(), "archcore-repository-"));
try {
  const repo = createJsonRepository({ directory });
  assert.deepEqual(await repo.get("missing", []), []);
  await repo.put("users", [{ id: "u1", credits: 10 }]);
  assert.deepEqual(await repo.get("users"), [{ id: "u1", credits: 10 }]);

  await Promise.all(Array.from({ length: 25 }, () => repo.update(
    "counter",
    (current) => ({ value: (current?.value || 0) + 1 }),
    { value: 0 }
  )));
  assert.deepEqual(await repo.get("counter"), { value: 25 });

  assert.equal(await repo.delete("users"), true);
  assert.equal(await repo.delete("users"), false);
  await assert.rejects(() => repo.get("../escape"), /Invalid repository key/);
  assert.deepEqual(await repo.health(), { ok: true, driver: "json" });
  console.log("[repository-contract] JSON adapter contract passed");
} finally {
  await fs.rm(directory, { recursive: true, force: true });
}
