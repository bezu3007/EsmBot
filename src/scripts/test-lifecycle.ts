import "dotenv/config";

async function run(): Promise<void> {
  const port = process.env.PORT?.trim() || "3001";
  const apiKey = process.env.API_KEY?.trim();

  if (!apiKey) {
    console.error(
      "API_KEY must be set in esm-telegram-bot/.env before running this test."
    );
    process.exit(1);
  }

  const baseUrl = `http://localhost:${port}`;
  const headers = {
    "Content-Type": "application/json",
    "X-API-Key": apiKey,
  };

  const uniqueSuffix = Date.now().toString().slice(-5);
  const casePayload = {
    caseId: `LIFE-${uniqueSuffix}`,
    caseNumber: `ESM-LIFE-${uniqueSuffix}`,
    issueDate: new Date().toISOString().slice(0, 10),
    projectName: "ESM Phase 6 Lifecycle Test",
    issue: "Verify full discussion lifecycle: open -> update -> close -> reopen.",
    caseType: "Error",
    module: "Sales",
    isUrgent: false,
    status: "Accepted",
    functionalConsultant: {
      employeeId: "39622",
      name: "Test Functional Consultant",
    },
    developer: {
      employeeId: "47394",
      name: "Test Developer",
    },
  };

  console.log("1. Opening discussion...");
  const openRes = await fetch(`${baseUrl}/api/discussions/open`, {
    method: "POST",
    headers,
    body: JSON.stringify(casePayload),
  });
  const openJson = await openRes.json();
  console.log("Open response:", openRes.status, openJson);
  if (!openRes.ok) process.exit(1);

  console.log("\n2. Posting case update...");
  const updateRes = await fetch(`${baseUrl}/api/discussions/update`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      caseId: casePayload.caseId,
      caseNumber: casePayload.caseNumber,
      previousStatus: "Accepted",
      currentStatus: "On Progress",
      updatedBy: "Test Developer",
      note: "Investigating root cause in report calculation.",
    }),
  });
  const updateJson = await updateRes.json();
  console.log("Update response:", updateRes.status, updateJson);
  if (!updateRes.ok || !updateJson.found) process.exit(1);

  console.log("\n3. Closing discussion...");
  const closeRes = await fetch(`${baseUrl}/api/discussions/close`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      caseId: casePayload.caseId,
      caseNumber: casePayload.caseNumber,
      finalStatus: "Solved",
      closedBy: "Test Functional Consultant",
    }),
  });
  const closeJson = await closeRes.json();
  console.log("Close response:", closeRes.status, closeJson);
  if (!closeRes.ok || closeJson.status !== "CLOSED") process.exit(1);

  console.log(
    "\n✅ Phase 6 lifecycle test passed! Check Telegram to confirm the topic is closed and its message history is preserved."
  );
}

run().catch((err) => {
  console.error("Phase 6 lifecycle test failed:", err);
  process.exit(1);
});