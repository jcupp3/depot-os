import { a as migrate, i as PgLedgerStore, l as PIN_RE, n as loadConfig, t as createDb, u as PgAuthStore } from "./assets/pool-DRsZaf96.js";
import { randomInt } from "node:crypto";
// server/cli.ts
async function run(args) {
	const config = loadConfig();
	const [cmd, ...rest] = args;
	if (!config.databaseUrl) {
		console.log("No DATABASE_URL set; nothing to do.");
		return;
	}
	const db = createDb(config.databaseUrl);
	try {
		if (cmd === "migrate") {
			const ran = await migrate(db, config.migrationsDir, console.log);
			console.log(ran.length ? `Applied ${ran.join(", ")}` : "Migrations are current");
			return;
		}
		if (cmd === "add-staff") {
			const [name, role] = rest;
			const pin = process.env.STAFF_PIN ?? "";
			if (!name || ![
				"owner",
				"manager",
				"clerk"
			].includes(role)) throw new Error("Usage: STAFF_PIN=1234 cli add-staff \"Name\" owner|manager|clerk");
			if (!PIN_RE.test(pin)) throw new Error("Set STAFF_PIN to 4 to 8 digits. It is never stored as typed.");
			const store = new PgLedgerStore(db);
			await migrate(db, config.migrationsDir);
			await store.ensureSeeded(config.seed);
			const { state } = await store.read();
			const owner = Object.values(state.staff.members).find((m) => m.active && m.role === "owner");
			let out;
			for (let i = 0; !out; i++) try {
				out = await store.execute({
					name: "staff.add",
					input: {
						name,
						role,
						pin: randomInt(1e3, 1e4).toString()
					}
				}, {
					at: (/* @__PURE__ */ new Date()).toISOString(),
					by: owner?.id
				}, `cli:add-staff:${Date.now()}:${i}`);
			} catch (e) {
				if (i > 20 || !(e instanceof Error) || !e.message.includes("already uses that PIN")) throw e;
			}
			await new PgAuthStore(db).setPin(String(out.result.staffId), pin);
			console.log(`Added ${name} (${role}) as ${out.result.staffId}`);
			return;
		}
		throw new Error("Commands: migrate, add-staff");
	} finally {
		await db.close();
	}
}
run(process.argv.slice(2)).catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
export {};

//# sourceMappingURL=cli.js.map