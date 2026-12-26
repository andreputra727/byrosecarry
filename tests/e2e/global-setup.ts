import { prepareTestDatabase } from "../helpers/test-database";

export default async function globalSetup() {
  await prepareTestDatabase();
}
