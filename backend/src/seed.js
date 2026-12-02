const processes = ["Customer Support", "Abandoned Cart", "Retention", "NDR"];
const podNames = ["North Pod", "South Pod", "East Pod", "West Pod", "Central Pod"];
const firstNames = ["Aarav","Vivaan","Aditya","Vihaan","Arjun","Sai","Reyansh","Ayaan","Krishna","Ishaan","Anaya","Diya","Aadhya","Saanvi","Pari","Myra","Ira","Sara","Riya","Anika","Kabir","Rudra","Dev","Neil","Mira","Tara","Aarohi","Kavya","Om","Yash"];
const lastNames = ["Shah","Patil","Joshi","Kulkarni","Deshmukh","Pawar","Mehta","Rao","Jain","More"];
const weekdays = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

function getSeedData() {
  const pods = podNames.map((name, i) => ({ id: `P${i+1}`, name, lead: firstNames[i] + " " + lastNames[i] }));
  const employees = firstNames.map((name, i) => ({
    id: `E${String(i+1).padStart(2,"0")}`,
    name: `${name} ${lastNames[i % lastNames.length]}`,
    email: `${name.toLowerCase()}${i+1}@example.com`,
    podId: `P${(i % 5)+1}`,
    weeklyOff: weekdays[i % 7],
    leaves: i === 7 ? [{ date: `${new Date().getFullYear()}-12-10`, reason: "Personal leave", approved: true }] : [],
    active: true
  }));

  const brands = Array.from({ length: 20 }, (_, i) => ({
    id: `B${String(i+1).padStart(2,"0")}`,
    name: ["Aster & Co","UrbanNest","GlowTheory","DailyHarvest","MellowSkin","NexaFit","PurePet","CasaLiving","TrailWorks","BrewCraft","NovaWear","KindCart","WellRoot","PixelHome","FreshAura","LittleSprout","OrbitGear","TrueForm","CloudNine","EverBite"][i],
    podId: `P${(i % 5)+1}`,
    active: true
  }));

  const assignments = [];
  // 16/20 brands (80%) have one dedicated employee covering all active processes.
  let employeeIndex = 0;
  brands.forEach((brand, i) => {
    const processList = i % 4 === 0 ? processes.slice(0, 3) : i % 4 === 1 ? processes.slice(0, 2) : [processes[i % processes.length]];
    const teamSize = i < 16 ? 1 : (i % 2 === 0 ? 2 : 3);
    const team = [];
    for (let j = 0; j < teamSize; j++) {
      team.push(employees[employeeIndex % employees.length]);
      employeeIndex++;
    }
    processList.forEach((proc, pIndex) => {
      const owners = teamSize === 1 ? [team[0]] : [team[pIndex % team.length]];
      // Some shared process coverage for the multi-resource brands.
      if (teamSize > 1 && pIndex === 0) owners.push(team[1]);
      owners.forEach(emp => assignments.push({ id: `A${assignments.length+1}`, employeeId: emp.id, brandId: brand.id, process: proc }));
    });
  });

  const rules = brands.flatMap((brand, i) => {
    const list = i % 4 === 0 ? processes.slice(0,3) : i % 4 === 1 ? processes.slice(0,2) : [processes[i % processes.length]];
    return list.map((proc, p) => ({
      id: `${brand.id}-${p}`, brandId: brand.id, process: proc,
      operation: i % 3 === 0 ? "ALL_DAYS" : i % 3 === 1 ? "NO_PUBLIC_HOLIDAYS" : "NO_SUNDAYS_OR_HOLIDAYS",
      minStaff: (i >= 16 && p === 0) ? 2 : 1
    }));
  });

  return {
    employees, brands, pods, processes,
    assignments, rules,
    holidays: [
      `${new Date().getFullYear()}-01-26`,
      `${new Date().getFullYear()}-08-15`,
      `${new Date().getFullYear()}-10-02`,
      `${new Date().getFullYear()}-12-25`
    ]
  };
}
module.exports = { getSeedData };
