import { describe, expect, it } from "bun:test";

import {
	classifySignInClient,
	summarizeSignInClients,
} from "../../../../../src/modules/player-insights/domain/SignInClient";

describe("classifySignInClient", () => {
	it("tells MDPro3 apart by its Unity user agent", () => {
		expect(classifySignInClient("UnityPlayer/2021.3.33f1 (UnityWebRequest/1.0)")).toBe("MDPro3");
	});

	it("tells the Android app before the browser, since its agent also says Mozilla", () => {
		expect(
			classifySignInClient(
				"Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
			),
		).toBe("Android");
	});

	it("calls desktop browsers Web and anything else Other", () => {
		expect(
			classifySignInClient("Mozilla/5.0 (X11; Linux x86_64; rv:161.0) Gecko Firefox/161.0"),
		).toBe("Web");
		expect(classifySignInClient("curl/8.0")).toBe("Other");
		expect(classifySignInClient(null)).toBe("Other");
		expect(classifySignInClient("")).toBe("Other");
	});
});

describe("summarizeSignInClients", () => {
	it("counts sessions per client with the latest one, most used first", () => {
		expect(
			summarizeSignInClients([
				{ userAgent: "UnityPlayer/2021", lastAt: new Date("2026-12-01T00:00:00.000Z") },
				{ userAgent: "UnityPlayer/2021", lastAt: new Date("2026-12-03T00:00:00.000Z") },
				{ userAgent: null, lastAt: new Date("2026-11-26T00:00:00.000Z") },
			]),
		).toEqual([
			{ client: "MDPro3", sessions: 2, lastAt: "2026-12-03T00:00:00.000Z" },
			{ client: "Other", sessions: 1, lastAt: "2026-11-26T00:00:00.000Z" },
		]);
	});
});
