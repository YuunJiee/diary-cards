// 快速記錄存檔的測試：npm test
import assert from "node:assert/strict";
import { buildNote, mergeText, noteBase } from "../src/note";
import { splitPhotos } from "../src/photos";
import { stripFrontmatter } from "../src/summary";

let passed = 0;
function test(name: string, fn: () => void) {
	fn();
	passed++;
	console.log("  ✓", name);
}

const resolve = (link: string) => {
	const path = link.split("|")[0];
	return /\.jpg$/.test(path) ? path : null;
};
const FM = "---\nmood: 3\n---\n";
function save(text: string, edit: (b: string) => string, newPhotos: string[] = [], remove: string[] = []): string {
	const split = splitPhotos(stripFrontmatter(text), resolve);
	const keptPaths = new Set(split.photos.map((p) => p.path).filter((p) => !remove.includes(p)));
	return buildNote(text, noteBase(text, split), { body: edit(split.body), preserved: split.preserved, keptPaths, newPhotos });
}

const BODIES = [
	"A\n\n![[a.jpg|300]]\n\nB",
	"A\n\n![說明](a.jpg)\n\nB",
	"A\n![[a.jpg]]\nB\n![[a.jpg]]\nC",
	"- 一\n\t![[a.jpg]]\n- 二",
	"```\na\n\n\n\nb\n```",
	"    縮排的程式碼\nx",
	"A\n\n![[a.jpg]]\n![[b.jpg]]\n\nB\n\n![[c.jpg]]",
	"![[a.jpg]]\n\nA",
];

test("只改屬性：內文一個字都不動", () => {
	for (const b of [...BODIES, "\n\nA\r\n\r\n\r\n![[a.jpg]]\r\n\r\n"]) assert.equal(save(FM + b, (x) => x), FM + b);
	assert.equal(save("沒有 frontmatter", (x) => x), "沒有 frontmatter");
});

test("改了內文：圖片和排版照原樣", () => {
	for (const b of BODIES) assert.equal(save(FM + "\n" + b, (x) => x + "\n\n多寫一句"), FM + "\n" + b + "\n\n多寫一句\n");
});

test("加照片、拿掉照片", () => {
	assert.equal(save(FM + BODIES[0], (x) => x, ["![[n.jpg]]"]), FM + BODIES[0] + "\n\n![[n.jpg]]\n");
	assert.equal(save(FM + BODIES[0], (x) => x, [], ["a.jpg"]), FM + "A\n\nB\n");
});

test("新日記接在範本後面，重試結果一樣", () => {
	const base = noteBase(null, splitPhotos("", resolve));
	base.template = "## 範本";
	const input = { body: "內文", preserved: [], keptPaths: new Set<string>(), newPhotos: ["![[n.jpg]]"] };
	const first = buildNote(FM + "## 範本", base, input);
	assert.equal(first, FM + "## 範本\n\n內文\n\n![[n.jpg]]\n");
	assert.equal(buildNote(first, base, input), first);
});

test("別處改過：合併兩邊的內文", () => {
	const m = (a: string, b: string, c: string) => mergeText(a, b, c, "\n\n");
	assert.equal(m("A", "A\n別處", "A"), "A\n別處");
	assert.equal(m("A", "A", "A\n我"), "A\n我");
	assert.equal(m("A", "A\n別處", "A\n\n我"), "A\n別處\n\n我");
	assert.equal(m("A", "B", "C"), "B\n\nC");
	assert.equal(m("", "別處", "我"), "別處\n\n我");
	assert.equal(m("A", "A\n我\n別處", "A\n我"), "A\n我\n別處");
	assert.equal(m("A", "B", ""), "B");
});

console.log(`${passed} passed`);
