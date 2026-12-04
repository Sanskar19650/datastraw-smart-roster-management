
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const { getSeedData } = require("./src/seed");
const { generateRoster, validateRoster } = require("./src/scheduler");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

let db = getSeedData();
let currentRoster = null;
let firebaseDb = null;

// Firebase initialization
if (process.env.USE_FIREBASE === "true") {
  try {
    const admin = require("firebase-admin");

    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.applicationDefault()
      });
    }

    firebaseDb = admin.firestore();

    console.log("Firebase Firestore enabled for roster snapshots");
  } catch (err) {
    console.error(
      "Firebase initialization failed; using in-memory demo data:",
      err.message
    );
  }
}

// Helpers
const sendError = (res, status, message) =>
  res.status(status).json({ error: message });

const idFor = (prefix, list) =>
  `${prefix}${String(list.length + 1).padStart(2, "0")}`;

const allowedOperations = [
  "ALL_DAYS",
  "NO_PUBLIC_HOLIDAYS",
  "NO_SUNDAYS_OR_HOLIDAYS"
];

// Check employee and brand pod compatibility
function validatePodAssignment(employee, brand) {
  if (!employee || !brand) {
    return "Employee or brand not found.";
  }

  if (employee.podId !== brand.podId) {
    return `Pod mismatch: employee belongs to ${employee.podId}, but brand belongs to ${brand.podId}.`;
  }

  return null;
}

// Persist generated roster snapshots
function persistRoster() {
  if (currentRoster && firebaseDb) {
    return firebaseDb
      .collection("rosters")
      .doc(currentRoster.month)
      .set(currentRoster);
  }

  return Promise.resolve();
}

// Regenerate roster after data changes
function refreshRoster() {
  if (currentRoster) {
    currentRoster = generateRoster(db, currentRoster.month);
    return persistRoster();
  }

  return Promise.resolve();
}

// Health check
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    storage: firebaseDb ? "firestore" : "memory"
  });
});

// Bootstrap
app.get("/api/bootstrap", (_req, res) => {
  res.json({
    ...db,
    roster: currentRoster
  });
});

// Current roster
app.get("/api/roster", (_req, res) => {
  res.json(currentRoster);
});

// Employee CRUD

app.post("/api/employees", async (req, res) => {
  const { name, email, podId, weeklyOff } = req.body;

  if (!name?.trim() || !email?.trim() || !podId || !weeklyOff) {
    return sendError(
      res,
      400,
      "Name, email, pod and weekly off are required."
    );
  }

  if (!db.pods.some((pod) => pod.id === podId)) {
    return sendError(res, 400, "Selected pod does not exist.");
  }

  if (
    db.employees.some(
      (employee) =>
        employee.email.toLowerCase() === email.trim().toLowerCase()
    )
  ) {
    return sendError(
      res,
      409,
      "An employee with this email already exists."
    );
  }

  const employee = {
    id: idFor("E", db.employees),
    name: name.trim(),
    email: email.trim().toLowerCase(),
    podId,
    weeklyOff,
    active: true,
    leaves: []
  };

  db.employees.push(employee);

  await refreshRoster();

  res.status(201).json(employee);
});

app.put("/api/employees/:id", async (req, res) => {
  const employee = db.employees.find(
    (item) => item.id === req.params.id
  );

  if (!employee) {
    return sendError(res, 404, "Employee not found.");
  }

  const { name, email, podId, weeklyOff } = req.body;

  if (!name?.trim() || !email?.trim() || !podId || !weeklyOff) {
    return sendError(
      res,
      400,
      "Name, email, pod and weekly off are required."
    );
  }

  if (!db.pods.some((pod) => pod.id === podId)) {
    return sendError(res, 400, "Selected pod does not exist.");
  }

  if (
    db.employees.some(
      (item) =>
        item.id !== employee.id &&
        item.email.toLowerCase() === email.trim().toLowerCase()
    )
  ) {
    return sendError(
      res,
      409,
      "Another employee already uses this email."
    );
  }

  // Prevent changing employee pod if it invalidates existing assignments.
  const employeeAssignments = db.assignments.filter(
    (assignment) => assignment.employeeId === employee.id
  );

  for (const assignment of employeeAssignments) {
    const brand = db.brands.find(
      (item) => item.id === assignment.brandId
    );

    if (brand && brand.podId !== podId) {
      return sendError(
        res,
        400,
        `Cannot move employee to ${podId}. Existing assignment ${assignment.id} belongs to brand ${brand.name} in ${brand.podId}.`
      );
    }
  }

  Object.assign(employee, {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    podId,
    weeklyOff
  });

  await refreshRoster();

  res.json(employee);
});

app.patch("/api/employees/:id/status", async (req, res) => {
  const employee = db.employees.find(
    (item) => item.id === req.params.id
  );

  if (!employee) {
    return sendError(res, 404, "Employee not found.");
  }

  employee.active = Boolean(req.body.active);

  await refreshRoster();

  res.json(employee);
});

// Brand CRUD

app.post("/api/brands", async (req, res) => {
  const { name, podId, processes = [] } = req.body;

  if (!name?.trim() || !podId) {
    return sendError(
      res,
      400,
      "Brand name and operational pod are required."
    );
  }

  if (!db.pods.some((pod) => pod.id === podId)) {
    return sendError(res, 400, "Selected pod does not exist.");
  }

  if (
    db.brands.some(
      (brand) => brand.name.toLowerCase() === name.trim().toLowerCase()
    )
  ) {
    return sendError(
      res,
      409,
      "A brand with this name already exists."
    );
  }

  const brand = {
    id: idFor("B", db.brands),
    name: name.trim(),
    podId,
    active: true
  };

  db.brands.push(brand);

  const error = saveBrandProcesses(brand.id, processes, podId);

  if (error) {
    db.brands = db.brands.filter(
      (item) => item.id !== brand.id
    );

    return sendError(res, 400, error);
  }

  await refreshRoster();

  res.status(201).json(brand);
});

app.put("/api/brands/:id", async (req, res) => {
  const brand = db.brands.find(
    (item) => item.id === req.params.id
  );

  if (!brand) {
    return sendError(res, 404, "Brand not found.");
  }

  const { name, podId, processes = [] } = req.body;

  if (!name?.trim() || !podId) {
    return sendError(
      res,
      400,
      "Brand name and operational pod are required."
    );
  }

  if (!db.pods.some((pod) => pod.id === podId)) {
    return sendError(res, 400, "Selected pod does not exist.");
  }

  if (
    db.brands.some(
      (item) =>
        item.id !== brand.id &&
        item.name.toLowerCase() === name.trim().toLowerCase()
    )
  ) {
    return sendError(
      res,
      409,
      "Another brand already uses this name."
    );
  }

  // Validate process employees against the new pod before changing data.
  const error = saveBrandProcesses(brand.id, processes, podId);

  if (error) {
    return sendError(res, 400, error);
  }

  Object.assign(brand, {
    name: name.trim(),
    podId,
    active: req.body.active !== false
  });

  await refreshRoster();

  res.json(brand);
});

// Save brand processes and assignments
function saveBrandProcesses(brandId, processes, targetPodId = null) {
  if (!Array.isArray(processes)) {
    return "Processes must be supplied as an array.";
  }

  const brand = db.brands.find(
    (item) => item.id === brandId
  );

  if (!brand) {
    return "Brand not found.";
  }

  const requiredPodId = targetPodId || brand.podId;
  const validNames = new Set(db.processes);

  // Validate all processes before changing existing data.
  for (const process of processes) {
    if (!validNames.has(process.name)) {
      return `Unsupported process: ${process.name}`;
    }

    if (
      !Number.isInteger(Number(process.minStaff)) ||
      Number(process.minStaff) < 1
    ) {
      return `Minimum staff for ${process.name} must be at least 1.`;
    }

    if (!allowedOperations.includes(process.operation)) {
      return `Invalid operating calendar for ${process.name}.`;
    }

    const employeeIds = Array.isArray(process.employeeIds)
      ? [...new Set(process.employeeIds)]
      : [];

    for (const employeeId of employeeIds) {
      const employee = db.employees.find(
        (item) =>
          item.id === employeeId &&
          item.active !== false
      );

      if (!employee) {
        return `One or more assigned employees for ${process.name} are unavailable.`;
      }

      if (employee.podId !== requiredPodId) {
        return `Pod mismatch for ${process.name}: ${employee.name} belongs to ${employee.podId}, but brand belongs to ${requiredPodId}.`;
      }
    }
  }

  // Apply changes only after successful validation.
  db.assignments = db.assignments.filter(
    (item) => item.brandId !== brandId
  );

  db.rules = db.rules.filter(
    (item) => item.brandId !== brandId
  );

  processes.forEach((process, index) => {
    db.rules.push({
      id: `${brandId}-${index + 1}`,
      brandId,
      process: process.name,
      operation: process.operation,
      minStaff: Number(process.minStaff)
    });

    [...new Set(process.employeeIds || [])].forEach(
      (employeeId) => {
        db.assignments.push({
          id: `A${db.assignments.length + 1}`,
          employeeId,
          brandId,
          process: process.name
        });
      }
    );
  });

  return null;
}

app.patch("/api/brands/:id/status", async (req, res) => {
  const brand = db.brands.find(
    (item) => item.id === req.params.id
  );

  if (!brand) {
    return sendError(res, 404, "Brand not found.");
  }

  brand.active = Boolean(req.body.active);

  await refreshRoster();

  res.json(brand);
});

// Employee-to-brand/process assignment management

app.get("/api/assignments", (_req, res) => {
  const rows = db.assignments.map((assignment) => ({
    ...assignment,
    employee:
      db.employees.find(
        (item) => item.id === assignment.employeeId
      ) || null,
    brand:
      db.brands.find(
        (item) => item.id === assignment.brandId
      ) || null
  }));

  res.json(rows);
});

// Create assignment
app.post("/api/assignments", async (req, res) => {
  const { employeeId, brandId, process } = req.body;

  const employee = db.employees.find(
    (item) =>
      item.id === employeeId &&
      item.active !== false
  );

  const brand = db.brands.find(
    (item) =>
      item.id === brandId &&
      item.active !== false
  );

  if (!employee) {
    return sendError(res, 400, "Select an active employee.");
  }

  if (!brand) {
    return sendError(res, 400, "Select an active brand.");
  }

  const podError = validatePodAssignment(employee, brand);

  if (podError) {
    return sendError(res, 400, podError);
  }

  if (!process || !db.processes.includes(process)) {
    return sendError(res, 400, "Select a valid process.");
  }

  const configured = db.rules.some(
    (rule) =>
      rule.brandId === brandId &&
      rule.process === process
  );

  if (!configured) {
    return sendError(
      res,
      400,
      "This process is not configured for the selected brand. Edit the brand first."
    );
  }

  const duplicate = db.assignments.some(
    (item) =>
      item.employeeId === employeeId &&
      item.brandId === brandId &&
      item.process === process
  );

  if (duplicate) {
    return sendError(
      res,
      409,
      "This employee is already assigned to this brand and process."
    );
  }

  const assignment = {
    id: `A${Date.now()}${Math.floor(Math.random() * 1000)}`,
    employeeId,
    brandId,
    process
  };

  db.assignments.push(assignment);

  await refreshRoster();

  res.status(201).json(assignment);
});

// Update assignment
app.put("/api/assignments/:id", async (req, res) => {
  const assignment = db.assignments.find(
    (item) => item.id === req.params.id
  );

  if (!assignment) {
    return sendError(res, 404, "Assignment not found.");
  }

  const { employeeId, brandId, process } = req.body;

  const employee = db.employees.find(
    (item) =>
      item.id === employeeId &&
      item.active !== false
  );

  const brand = db.brands.find(
    (item) =>
      item.id === brandId &&
      item.active !== false
  );

  if (!employee) {
    return sendError(res, 400, "Select an active employee.");
  }

  if (!brand) {
    return sendError(res, 400, "Select an active brand.");
  }

  const podError = validatePodAssignment(employee, brand);

  if (podError) {
    return sendError(res, 400, podError);
  }

  if (!process || !db.processes.includes(process)) {
    return sendError(res, 400, "Select a valid process.");
  }

  if (
    !db.rules.some(
      (rule) =>
        rule.brandId === brandId &&
        rule.process === process
    )
  ) {
    return sendError(
      res,
      400,
      "This process is not configured for the selected brand."
    );
  }

  if (
    db.assignments.some(
      (item) =>
        item.id !== assignment.id &&
        item.employeeId === employeeId &&
        item.brandId === brandId &&
        item.process === process
    )
  ) {
    return sendError(
      res,
      409,
      "This assignment already exists."
    );
  }

  Object.assign(assignment, {
    employeeId,
    brandId,
    process
  });

  await refreshRoster();

  res.json(assignment);
});

// Delete assignment
app.delete("/api/assignments/:id", async (req, res) => {
  const index = db.assignments.findIndex(
    (item) => item.id === req.params.id
  );

  if (index === -1) {
    return sendError(res, 404, "Assignment not found.");
  }

  const [removed] = db.assignments.splice(index, 1);

  await refreshRoster();

  res.json({
    success: true,
    removed
  });
});

// Generate roster
app.post("/api/roster/generate", async (req, res) => {
  const month =
    req.body.month ||
    new Date().toISOString().slice(0, 7);

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return sendError(
      res,
      400,
      "Month must use YYYY-MM format."
    );
  }

  currentRoster = generateRoster(db, month);

  await persistRoster();

  res.json(currentRoster);
});

// Update roster status
app.post("/api/roster/status", async (req, res) => {
  const { date, employeeId, status } = req.body;

  if (!currentRoster) {
    return sendError(res, 400, "Generate a roster first.");
  }

  if (!["WORK", "OFF", "LEAVE", "HOLIDAY"].includes(status)) {
    return sendError(res, 400, "Invalid status.");
  }

  const day = currentRoster.days.find(
    (item) => item.date === date
  );

  if (!day) {
    return sendError(res, 404, "Roster date not found.");
  }

  const cell = day.assignments.find(
    (item) => item.employeeId === employeeId
  );

  if (!cell) {
    return sendError(res, 404, "Employee not found in roster.");
  }

  cell.status = status;

  if (status !== "WORK") {
    cell.work = [];
  }

  currentRoster.validation = validateRoster(db, currentRoster);

  await persistRoster();

  res.json(currentRoster);
});

// Employee leave
app.post("/api/employee/leave", async (req, res) => {
  const {
    employeeId,
    date,
    reason = "Planned leave"
  } = req.body;

  const employee = db.employees.find(
    (item) => item.id === employeeId
  );

  if (!employee) {
    return sendError(res, 404, "Employee not found.");
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
    return sendError(
      res,
      400,
      "Date must use YYYY-MM-DD format."
    );
  }

  if (
    !employee.leaves.some(
      (leave) => leave.date === date
    )
  ) {
    employee.leaves.push({
      date,
      reason,
      approved: true
    });
  }

  await refreshRoster();

  res.json({
    employee,
    roster: currentRoster
  });
});

// Serve the React production build from the same Render service.
// The frontend is built into ../frontend/build by the Render build command.
const frontendBuildPath = path.join(__dirname, "../frontend/build");

app.use(express.static(frontendBuildPath));

// Keep unknown API requests as JSON 404s instead of returning React HTML.
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

// React single-page application fallback (must be after API routes).
app.get("*", (_req, res) => {
  res.sendFile(path.join(frontendBuildPath, "index.html"), (err) => {
    if (err) {
      console.error("Unable to serve frontend build:", err.message);
      if (!res.headersSent) {
        res.status(500).send("Frontend build not found. Check the Render build command.");
      }
    }
  });
});

// Start server
const port = process.env.PORT || 5000;

app.listen(port, () => {
  console.log(
    `DataStraw roster API running on http://localhost:${port}`
  );
});
