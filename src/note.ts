// 快速記錄存檔時，從舊的筆記內容算出新的內容。不依賴 Obsidian，可以直接測試（test/note.test.ts）。
import { placePhotos, SplitBody } from "./photos";
import { FRONTMATTER_RE, stripFrontmatter } from "./summary";

/** 打開編輯畫面時的筆記；存檔失敗再重試時，同一份會繼續用 */
export interface NoteBase {
	/** 打開時的全文；null 代表那時還沒有這篇 */
	original: string | null;
	split: SplitBody;
	/** 現在檔案裡應該是什麼；跟實際不同代表別處改過 */
	current: string | null;
	/** 新建時範本的內文，寫的內容接在後面 */
	template: string;
}

export function noteBase(original: string | null, split: SplitBody): NoteBase {
	return { original, split, current: original, template: "" };
}

/** 新的全文；內文和照片都沒改就原封不動。newPhotos 是這次加的照片的連結 */
export function buildNote(
	text: string,
	base: NoteBase,
	input: { body: string; preserved: string[]; keptPaths: Set<string>; newPhotos: string[] }
): string {
	const kept = base.split.photos.filter((p) => input.keptPaths.has(p.path));
	const unchanged = input.body === base.split.body && kept.length === base.split.photos.length && !input.newPhotos.length;
	if (base.original !== null && unchanged) return text;

	const fm = FRONTMATTER_RE.exec(text)?.[0] ?? "---\n---\n";
	const lead = /^(?:[ \t]*\r?\n)*/.exec(stripFrontmatter(base.original ?? ""))![0];
	// 原本就在內文裡的照片照原樣放回原來的位置，新照片接在最後
	const withPhotos = placePhotos(input.body, [...kept.map((p) => ({ link: p.line, anchor: p.anchor })), ...input.newPhotos.map((link) => ({ link }))]);
	const body = [base.template, input.preserved.join("\n"), withPhotos].filter(Boolean).join("\n\n");
	return (fm.endsWith("\n") ? fm : fm + "\n") + lead + body + "\n";
}

/** 存檔時發現筆記在別處改過 */
export class ChangedElsewhereError extends Error {}

/** 只有一邊改過就用那邊；兩邊都改了就都留著，我寫的接在後面 */
export function mergeText(initial: string, latest: string, mine: string, sep: string): string {
	if (mine === initial) return latest;
	if (latest === initial) return mine;
	if (latest.includes(mine)) return latest;
	// 我只是往下多寫：只接多寫的那一段
	const added = mine.startsWith(initial) ? mine.slice(initial.length).replace(/^\s*\n/, "").trimEnd() : mine;
	return [latest, added].filter((s) => s.trim()).join(sep);
}
