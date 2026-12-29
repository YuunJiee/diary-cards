// 快速記錄存檔的測試：npm test
import assert from "node:assert/strict";
import { buildNote, mergePhotos, mergeText, movePaths, noteBase } from "../src/note";
import { splitPhotos } from "../src/photos";
import { stripFrontmatter } from "../src/summary";
import type { Draft, DraftPhoto } from "../src/ui";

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

test("別處改過：合併兩邊的照片和封面", () => {
	const draft = (paths: string[], coverPath?: string): Draft => ({
		date: "2026-09-24", exists: true, oneLiner: "", body: "", preserved: [], base: noteBase("", splitPhotos("", () => null)),
		photos: paths.map((path) => ({ path, url: path })), coverPath, hasCover: !!coverPath,
	});
	const kept = (path: string): DraftPhoto => ({ kind: "existing", photo: { path, url: path } });
	const added: DraftPhoto = { kind: "new", data: new ArrayBuffer(0), ext: "jpg", url: "new" };
	const run = (old: Draft, latest: Draft, photos: DraftPhoto[], coverIndex: number | null) => {
		const r = mergePhotos(old, latest, { photos, coverIndex });
		return [r.photos.map((p) => (p.kind === "new" ? "new" : p.photo.path)).join(), r.coverIndex];
	};
	const ab = draft(["a", "b"], "a");
	// 我刪 a、加一張；別處加 c
	assert.deepEqual(run(ab, draft(["a", "b", "c"], "a"), [kept("b"), added], 0), ["b,c,new", 0]);
	// 別處刪 b，我沒動照片
	assert.deepEqual(run(ab, draft(["a"], "a"), [kept("a"), kept("b")], 0), ["a", 0]);
	// 別處換封面；我沒換就用別處的，我換了就用我的
	assert.deepEqual(run(ab, draft(["a", "b"], "b"), [kept("a"), kept("b")], 0), ["a,b", 1]);
	assert.deepEqual(run(ab, draft(["a", "b", "c"], "c"), [kept("a"), kept("b"), added], 2), ["a,b,c,new", 3]);
	// 封面在內文以外：不動
	assert.deepEqual(run(draft(["a"], "x"), draft(["a", "c"], "x"), [kept("a")], null), ["a,c", null]);
	// 上次已經存進附件的照片，別處的內文裡也有了：不重複
	assert.deepEqual(run(ab, draft(["a", "b", "n"], "a"), [kept("a"), kept("b"), kept("n")], 0), ["a,b,n", 0]);
});

test("搬走照片或資料夾，月封面跟著改", () => {
	const covers = { "2026-09": "img/a.jpg", "2026-10": "img2/b.jpg" };
	assert.deepEqual(movePaths(covers, "img/a.jpg", "x/c.jpg"), { ...covers, "2026-09": "x/c.jpg" });
	assert.deepEqual(movePaths(covers, "img", "photos"), { ...covers, "2026-09": "photos/a.jpg" });
	assert.equal(movePaths(covers, "other", "y"), null);
});

console.log(`${passed} passed`);
