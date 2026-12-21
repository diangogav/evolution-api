import { Elysia } from "elysia";

import { GetActiveDonors } from "../../modules/entitlements/application/GetActiveDonors";
import { ActiveDonorPostgresRepository } from "../../modules/entitlements/infrastructure/ActiveDonorPostgresRepository";
import { ActiveDonorsSchema } from "../../modules/entitlements/infrastructure/ActiveDonorSchemas";
import { jsonOk } from "../openapi/responses";

const getActiveDonors = new GetActiveDonors(new ActiveDonorPostgresRepository());

export const publicDonorsRouter = new Elysia().get(
	"/donors",
	({ set }) => {
		set.headers["Cache-Control"] = "public, max-age=60";
		return getActiveDonors.run();
	},
	{
		detail: {
			tags: ["Cosmetics"],
			summary: "Get the active donors",
			description:
				"Public list of the players whose donor tier is active, for clients to show a badge beside their name. It never tells amounts, dates or anything from the donation itself.",
			responses: {
				200: jsonOk(ActiveDonorsSchema, "Donors retrieved successfully", {
					donors: [{ userId: "c1310dd9-7a15-449a-99ec-08519391839d", username: "Yugi" }],
				}),
			},
		},
	},
);
