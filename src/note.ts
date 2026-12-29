// 快速記錄存檔時，從舊的筆記內容算出新的內容。不依賴 Obsidian，可以直接測試（test/note.test.ts）。
import { placePhotos, SplitBody } from "./photos";
import { FRONTMATTER_RE, stripFrontmatter } from "./summary";
import type { Draft, DraftPhoto } from "./ui";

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

/** 封面是內文裡的哪一張；cover 指到內文以外的圖（或讀不到）時是 null，存檔時不去動它 */
export function draftCover(dr: Draft): number | null {
	const found = dr.photos.findIndex((p) => p.path === dr.coverPath);
	return found >= 0 ? found : dr.hasCover ? null : 0;
}

/** 合併兩邊的照片：最新的照片去掉我刪的，再接上我加的；我換過封面就用我的 */
export function mergePhotos(
	old: Draft,
	latest: Draft,
	mine: { photos: DraftPhoto[]; coverIndex: number | null }
): { photos: DraftPhoto[]; coverIndex: number | null } {
	const pathOf = (p: DraftPhoto | undefined) => (p?.kind === "existing" ? p.photo.path : undefined);
	const oldPaths = new Set(old.photos.map((p) => p.path));
	const latestPaths = new Set(latest.photos.map((p) => p.path));
	const myPaths = new Set(mine.photos.map(pathOf));
	const photos: DraftPhoto[] = [
		...latest.photos.filter((p) => !oldPaths.has(p.path) || myPaths.has(p.path)).map((photo): DraftPhoto => ({ kind: "existing", photo })),
		...mine.photos.filter((p) => {
			const path = pathOf(p);
			return path === undefined || (!oldPaths.has(path) && !latestPaths.has(path));
		}),
	];
	const oldCover = draftCover(old);
	const latestCover = draftCover(latest);
	const myCover = mine.coverIndex === null ? undefined : mine.photos[mine.coverIndex];
	const coverChanged = !!myCover && (oldCover === null || pathOf(myCover) !== old.photos[oldCover]?.path);
	if (latestCover === null && !coverChanged) return { photos, coverIndex: null };
	const cover = coverChanged ? pathOf(myCover) : latest.photos[latestCover ?? 0]?.path;
	const at = photos.findIndex((p) => (coverChanged && p === myCover) || (cover !== undefined && pathOf(p) === cover));
	return { photos, coverIndex: Math.max(0, at) };
}

/** 檔案或資料夾從 from 搬到 to 之後的路徑；沒有受影響就回傳 null */
export function movePaths(paths: Record<string, string>, from: string, to: string): Record<string, string> | null {
	const out = { ...paths };
	let changed = false;
	for (const [key, path] of Object.entries(paths)) {
		if (path !== from && !path.startsWith(from + "/")) continue;
		out[key] = to + path.slice(from.length);
		changed = true;
	}
	return changed ? out : null;
}
