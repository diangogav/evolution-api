import type { Logger } from "../../../shared/logger/domain/Logger";
import type { SyncBotLooks } from "../application/SyncBotLooks";

// Brings the looks of the bots in step with the bot catalog on a fixed period. A sync
// that finds them equal writes nothing; a failing one is logged, never thrown.
export class BotLooksWorker {
	private timer: ReturnType<typeof setTimeout> | null = null;
	private running = false;

	constructor(
		private readonly sync: Pick<SyncBotLooks, "run">,
		private readonly everyMs: number,
		private readonly logger: Logger,
	) {}

	start(): void {
		if (this.running) return;
		this.running = true;
		this.logger.info(`Bot looks worker started (syncs every ${this.everyMs} ms)`);
		this.schedule(0);
	}

	stop(): void {
		this.running = false;
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
	}

	async runOnce(): Promise<void> {
		try {
			const result = await this.sync.run();
			if (result.status === "synced") {
				this.logger.info(`Bot looks synced ${JSON.stringify(result)}`);
			}
		} catch (error) {
			this.logger.error(error as Error);
		}
	}

	private schedule(delayMs: number): void {
		if (!this.running) return;
		this.timer = setTimeout(async () => {
			await this.runOnce();
			this.schedule(this.everyMs);
		}, delayMs);
	}
}
