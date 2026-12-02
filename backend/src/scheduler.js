
const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

const iso = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function isRequired(rule, date, holidays = []) {
  const day = date.getDay();
  const holiday = holidays.includes(iso(date));

  if (rule.operation === "ALL_DAYS") return true;
  if (rule.operation === "NO_PUBLIC_HOLIDAYS") return !holiday;
  if (rule.operation === "NO_SUNDAYS_OR_HOLIDAYS") {
    return day !== 0 && !holiday;
  }

  return true;
}

function isOnApprovedLeave(employee, dateKey) {
  return (employee.leaves || []).some(
    (leave) => leave.date === dateKey && leave.approved === true
  );
}

function getActiveBrand(data, brandId) {
  return data.brands.find(
    (brand) => brand.id === brandId && brand.active !== false
  );
}

function getEligibleEmployees(data, rule, dateKey, currentDay, assignedToday, employeeLoad) {
  const employeeIds = [
    ...new Set(
      data.assignments
        .filter(
          (assignment) =>
            assignment.brandId === rule.brandId &&
            assignment.process === rule.process
        )
        .map((assignment) => assignment.employeeId)
    )
  ];

  return employeeIds
    .map((id) => data.employees.find((employee) => employee.id === id))
    .filter(Boolean)
    .filter((employee) => employee.active !== false)
    .filter((employee) => !isOnApprovedLeave(employee, dateKey))
    .filter((employee) => {
      const assignedBrand = assignedToday.get(employee.id);
      return !assignedBrand || assignedBrand === rule.brandId;
    })
    .sort((a, b) => {
      const aWeeklyOff = a.weeklyOff === currentDay ? 1 : 0;
      const bWeeklyOff = b.weeklyOff === currentDay ? 1 : 0;

      if (aWeeklyOff !== bWeeklyOff) {
        return aWeeklyOff - bWeeklyOff;
      }

      const loadDifference =
        (employeeLoad[a.id] || 0) - (employeeLoad[b.id] || 0);

      if (loadDifference !== 0) return loadDifference;

      return a.id.localeCompare(b.id);
    });
}

function generateRoster(data, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) {
    throw new Error("Month must use YYYY-MM format.");
  }

  const [year, mon] = month.split("-").map(Number);
  const dayCount = new Date(year, mon, 0).getDate();
  const days = [];

  // Count assigned process slots to distribute work fairly.
  const employeeLoad = Object.fromEntries(
    data.employees.map((employee) => [employee.id, 0])
  );

  for (let dayNumber = 1; dayNumber <= dayCount; dayNumber++) {
    const date = new Date(year, mon - 1, dayNumber);
    const dateKey = iso(date);
    const currentDay = dayNames[date.getDay()];
    const holiday = (data.holidays || []).includes(dateKey);

    const dailyAssignments = data.employees.map((employee) => {
      let status = "OFF";

      if (isOnApprovedLeave(employee, dateKey)) {
        status = "LEAVE";
      } else if (holiday) {
        status = "HOLIDAY";
      }

      return {
        employeeId: employee.id,
        status,
        work: []
      };
    });

    // An employee may cover multiple processes for one brand,
    // but cannot work for another brand on the same date.
    const assignedToday = new Map();

    const requirements = (data.rules || [])
      .filter((rule) => {
        return (
          getActiveBrand(data, rule.brandId) &&
          isRequired(rule, date, data.holidays || [])
        );
      })
      .slice()
      .sort((a, b) => {
        // Schedule higher staffing requirements first.
        return Number(b.minStaff || 1) - Number(a.minStaff || 1);
      });

    for (const rule of requirements) {
      const requiredStaff = Math.max(1, Number(rule.minStaff) || 1);

      const eligible = getEligibleEmployees(
        data,
        rule,
        dateKey,
        currentDay,
        assignedToday,
        employeeLoad
      );

      const alreadyAssigned = new Set(
        dailyAssignments
          .filter((cell) => cell.status === "WORK")
          .filter((cell) =>
            cell.work.some(
              (work) =>
                work.brandId === rule.brandId &&
                work.process === rule.process
            )
          )
          .map((cell) => cell.employeeId)
      );

      let covered = alreadyAssigned.size;

      for (const employee of eligible) {
        if (covered >= requiredStaff) break;
        if (alreadyAssigned.has(employee.id)) continue;

        const cell = dailyAssignments.find(
          (item) => item.employeeId === employee.id
        );

        if (!cell) continue;

        cell.status = "WORK";

        cell.work.push({
          brandId: rule.brandId,
          process: rule.process
        });

        assignedToday.set(employee.id, rule.brandId);
        employeeLoad[employee.id] =
          (employeeLoad[employee.id] || 0) + 1;

        alreadyAssigned.add(employee.id);
        covered++;
      }
    }

    days.push({
      date: dateKey,
      day: currentDay,
      assignments: dailyAssignments
    });
  }

  const roster = {
    month,
    generatedAt: new Date().toISOString(),
    days
  };

  roster.validation = validateRoster(data, roster);

  return roster;
}

function validateRoster(data, roster) {
  const issues = [];

  for (const day of roster.days || []) {
    const date = new Date(`${day.date}T12:00:00`);
    const currentDay = dayNames[date.getDay()];
    const cells = day.assignments || [];

    const requirements = (data.rules || []).filter(
      (rule) =>
        getActiveBrand(data, rule.brandId) &&
        isRequired(rule, date, data.holidays || [])
    );

    // Validate minimum staffing for every required process.
    for (const rule of requirements) {
      const assignedEmployeeIds = new Set();

      cells.forEach((cell) => {
        if (
          cell.status === "WORK" &&
          (cell.work || []).some(
            (work) =>
              work.brandId === rule.brandId &&
              work.process === rule.process
          )
        ) {
          assignedEmployeeIds.add(cell.employeeId);
        }
      });

      const assigned = assignedEmployeeIds.size;
      const required = Math.max(1, Number(rule.minStaff) || 1);

      if (assigned < required) {
        const brand = data.brands.find(
          (item) => item.id === rule.brandId
        );

        issues.push({
          type: "COVERAGE_GAP",
          severity: "ERROR",
          date: day.date,
          brand: brand?.name || rule.brandId,
          process: rule.process,
          required,
          assigned,
          message:
            `${brand?.name || rule.brandId} / ${rule.process}: ` +
            `${assigned}/${required} staff on ${day.date}`
        });
      }
    }

    // Validate each employee's daily assignment.
    for (const cell of cells) {
      const employee = data.employees.find(
        (item) => item.id === cell.employeeId
      );

      if (!employee) {
        issues.push({
          type: "UNKNOWN_EMPLOYEE",
          severity: "ERROR",
          date: day.date,
          employeeId: cell.employeeId,
          message: `Unknown employee ${cell.employeeId} in roster on ${day.date}`
        });
        continue;
      }

      const work = cell.work || [];

      if (cell.status === "WORK" && work.length === 0) {
        issues.push({
          type: "EMPTY_WORK_ASSIGNMENT",
          severity: "ERROR",
          date: day.date,
          employee: employee.name,
          message: `${employee.name} is marked WORK but has no process assignment on ${day.date}`
        });
      }

      if (cell.status !== "WORK" && work.length > 0) {
        issues.push({
          type: "STATUS_WORK_MISMATCH",
          severity: "ERROR",
          date: day.date,
          employee: employee.name,
          message: `${employee.name} has process assignments but status is ${cell.status} on ${day.date}`
        });
      }

      if (
        cell.status === "WORK" &&
        isOnApprovedLeave(employee, day.date)
      ) {
        issues.push({
          type: "LEAVE_CONFLICT",
          severity: "ERROR",
          date: day.date,
          employee: employee.name,
          message: `${employee.name} is scheduled during approved leave on ${day.date}`
        });
      }

      if (cell.status === "WORK" && employee.active === false) {
        issues.push({
          type: "INACTIVE_EMPLOYEE",
          severity: "ERROR",
          date: day.date,
          employee: employee.name,
          message: `${employee.name} is inactive but scheduled on ${day.date}`
        });
      }

      const distinctBrands = new Set(
        work.map((item) => item.brandId)
      );

      if (distinctBrands.size > 1) {
        issues.push({
          type: "DOUBLE_BOOKING",
          severity: "ERROR",
          date: day.date,
          employee: employee.name,
          brands: [...distinctBrands],
          message: `${employee.name} is assigned to multiple brands on ${day.date}`
        });
      }

      // Detect duplicate process entries for the same employee.
      const processKeys = work.map(
        (item) => `${item.brandId}::${item.process}`
      );

      if (new Set(processKeys).size !== processKeys.length) {
        issues.push({
          type: "DUPLICATE_PROCESS_ASSIGNMENT",
          severity: "ERROR",
          date: day.date,
          employee: employee.name,
          message: `${employee.name} has a duplicate process assignment on ${day.date}`
        });
      }
    }
  }

  const errors = issues.filter(
    (issue) => issue.severity === "ERROR"
  );

  const warnings = issues.filter(
    (issue) => issue.severity === "WARNING"
  );

  return {
    valid: errors.length === 0,
    issueCount: issues.length,
    errorCount: errors.length,
    warningCount: warnings.length,
    issues
  };
}

module.exports = {
  generateRoster,
  validateRoster
};
