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

  console.log(`1. Checking health endpoint: GET ${baseUrl}/api/health`);
  const healthRes = await fetch(`${baseUrl}/api/health`);
  const healthJson = await healthRes.json();
  console.log("Health response:", healthRes.status, healthJson);

  if (!healthRes.ok) {
    process.exit(1);
  }

  const uniqueSuffix = Date.now().toString().slice(-5);
  const mockCasePayload = {
    caseId: `TEST-${uniqueSuffix}`,
    caseNumber: `ESM-TEST-${uniqueSuffix}`,
    issueDate: new Date().toISOString().slice(0, 10),
    projectName: "ESM Phase 3 Verification Project",
    projectNameId: 101,
    issue: "Mock test case: verify Forum Topic creation, HTML formatting, and duplicate prevention.",
    caseType: "Bug",
    module: "Escalation Management",
    developmentStatus: "In Progress",
    isUrgent: true,
    status: "Open",
    functionalConsultant: {
      employeeId: "39622",
      name: "Test Functional Consultant",
    },
    developer: {
      employeeId: "47394",
      name: "Test Developer",
    },
  };

  console.log(
    `\n2. Opening discussion (1st call): POST ${baseUrl}/api/discussions/open`
  );
  const firstRes = await fetch(`${baseUrl}/api/discussions/open`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey,
    },
    body: JSON.stringify(mockCasePayload),
  });
  const firstJson = await firstRes.json();
  console.log("First open response:", firstRes.status, firstJson);

  if (!firstRes.ok) {
    process.exit(1);
  }

  console.log(
    `\n3. Re-opening same case (duplicate prevention check): POST ${baseUrl}/api/discussions/open`
  );
  const secondRes = await fetch(`${baseUrl}/api/discussions/open`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey,
    },
    body: JSON.stringify(mockCasePayload),
  });
  const secondJson = await secondRes.json();
  console.log("Second open response:", secondRes.status, secondJson);

  if (!secondRes.ok) {
    process.exit(1);
  }

  if (
    secondJson.existing === true &&
    secondJson.messageThreadId === firstJson.messageThreadId
  ) {
    console.log(
      "\n✅ Phase 3 test passed: topic created once and duplicate call reused the existing thread!"
    );
  } else {
    console.error("\n❌ Duplicate prevention check failed!");
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Phase 3 test failed:", err);
  process.exit(1);
});