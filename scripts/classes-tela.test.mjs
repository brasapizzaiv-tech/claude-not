// Classe do Tailwind escrita errado não dá erro: some em silêncio e o layout do celular embaralha.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

test("consulta de largura do cartão: é @max-[…], não max-@[…]", () => {
  const erradas = readdirSync("src", { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith(".tsx"))
    .map((f) => `${f.parentPath}/${f.name}`)
    .filter((f) => /(?:max|min)-@/.test(readFileSync(f, "utf8")));
  assert.deepEqual(erradas, []);
});
