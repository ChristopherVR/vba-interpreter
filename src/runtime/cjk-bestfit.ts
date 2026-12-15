// Windows best fits observed with WideCharToMultiByte(page, 0, ...).
// Apply only to unassigned code points. Canonical mappings and user-defined
// characters take precedence. Do not normalize an arbitrary user's string.
export function cjkBestFits(encode: Uint16Array, page: 936 | 949 | 950): void {
	function alias(unit: number, target: number): void {
		if (encode[unit] === 63) encode[unit] = encode[target]!;
	}
	function map(from: string, to: string): void {
		for (let i = 0; i < from.length; i++) alias(from.charCodeAt(i), to.charCodeAt(i));
	}
	function run(first: number, to: string): void {
		for (let i = 0; i < to.length; i++) alias(first + i, to.charCodeAt(i));
	}

	if (page === 936) {
		map('¢£¥¦ª\u00ad¯²³´µ¹ºÀÁÈÉÊÌÍÐÒÓÙÚÜÝÞâðýþ‾∘∼', '￠￡￥|a-ˉ23′μ1oàáèéêìíDòóùúüYTaeyt￣°～');
		map('ĀĒĚĪŌŪǁǍǏǑǓǕǗǙǛ', 'āēěīōū∥ǎǐǒǔǖǘǚǜ');
	} else if (page === 950) {
		map('¡¢£¥¦¨©ª\u00ad®²³´µ¸¹º', '!￠￡￥|‥ca-R23’μ﹐1o');
		run(0xc0, 'AAAAAAACEEEEIIIIDNOOOOO?OUUUUYTsaaaaaaaceeeeiiiienooooo?ouuuuyty');
		map('\u0305―‖•․″‾∖∘≣⌇☉♁〜〰＂＇［］＾｀､', '¯─∥‧˙〃￣﹨°≡︴⊙⊕～﹋”’〔〕︿‘﹑');
	} else {
		map('¢£¥¦©«¬µ»Đ₩', '￠￡￥|ⓒ≪￢μ≫đ\\');
		run(0xc0, 'AAAAAA?CEEEEIIII?NOOOOO??UUUUY??aaaaaa?ceeeeiiii?nooooo??uuuuy?y');
		for (let i = 0; i < 26; i++) alias(0x24b6 + i, 0x24d0 + i);
		// Hangul jamo reduce to compatibility forms for the ANSI round trip.
		run(
			0x1100,
			'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ?ㅥㅦ????ㅭ?ㅮㅱㅲ?ㅳㅄㅴㅵ???ㅶ?ㅷ?ㅸㅹㅺㅻㅼ??ㅽ???ㅾ?????ㅅㅆㅅㅆㅿ????ㆂㆃㆀ????ㅇ?ㅈㅉㅈㅉ??ㅊㅊ?ㆄㆅㆆ?????ㅤ',
		);
		run(
			0x1161,
			'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ??????????????ㆇㆈ??ㆉ????????ㆊㆋ?ㆌ?????????ㆍ??ㆎ',
		);
		run(
			0x11a8,
			'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ???ㅦㅧㅨ???ㅩ?ㅪ????ㅫ???ㅬ?ㅭ??ㅮㅯ?ㅰ??????ㅸㅺㅼ?ㅽㅿ??ㆀ?ㅇㆂㆃ?ㆄ????ㆆ',
		);
		run(
			0xffa0,
			'ㅤㄱㄲㄳㄴㄵㄶㄷㄸㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅃㅄㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ???ㅏㅐㅑㅒㅓㅔ??ㅕㅖㅗㅘㅙㅚ??ㅛㅜㅝㅞㅟㅠ??ㅡㅢㅣ',
		);
	}

	// Enclosed ideographs and kanbun. Only substitute the documented range.
	run(0x3192, '一二三四上中下甲乙丙丁天地人');
	const core = '一二三四五六七八九十月火水木金土日株有社名特';
	run(
		0x3220,
		core + (page === 936 ? '财祝劳代呼学监企资协祭休自至' : '財祝勞代呼學監企資協祭休自至'),
	);
	run(
		0x3280,
		core +
			(page === 936
				? '财祝劳秘男女适优?注项休写??????医宗学监企资协夜'
				: '財祝勞秘男女適優印注項休寫正上中下左右醫宗學監企資協夜'),
	);
	for (let unit = 0xf900; unit <= 0xfa2d; unit++) {
		if (unit === 0xfa16 || (page === 950 && (unit === 0xf92c || unit === 0xf9e7))) continue;
		const canonical = String.fromCharCode(unit).normalize('NFC');
		if (canonical.length === 1) alias(unit, canonical.charCodeAt(0));
	}
	if (page !== 949) alias(0xfa16, 0x8c6c);
}
