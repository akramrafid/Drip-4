import divisionsRaw from "@/lib/data/bangladesh-geocode/divisions.json";
import districtsRaw from "@/lib/data/bangladesh-geocode/districts.json";
import upazilasRaw from "@/lib/data/bangladesh-geocode/upazilas.json";
import dhakaCityThanasRaw from "@/lib/data/bangladesh-geocode/dhaka-city-thanas.json";

interface RawPhpMyAdminEntry<T> {
  type?: string;
  data?: T[];
}

function extractTable<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) {
    const table = raw.find(
      (entry): entry is RawPhpMyAdminEntry<T> =>
        typeof entry === "object" && entry !== null && (entry as RawPhpMyAdminEntry<T>).type === "table",
    );
    if (table?.data) return table.data;
    return raw as T[];
  }
  return [];
}

interface RawDivision {
  id: string;
  name: string;
  bn_name: string;
}

interface RawDistrict {
  id: string;
  division_id: string;
  name: string;
  bn_name: string;
}

interface RawUpazila {
  id: string;
  district_id: string;
  name: string;
  bn_name: string;
}

interface RawDhakaThana {
  id: string;
  name: string;
  cityCorporation: string;
  cityCorporationBn: string;
  districtId: string;
  postcode: string | null;
}

export interface BdDivision {
  id: string;
  name: string;
  bnName: string;
}

export interface BdDistrict {
  id: string;
  divisionId: string;
  divisionName: string;
  name: string;
  bnName: string;
}

export interface BdAreaOption {
  id: string;
  districtId: string;
  name: string;
  bnName: string;
  zoneCode: "dhaka_metro" | "outside_dhaka";
  groupLabel: string;
}

// Common Dhaka City neighborhood names shoppers type that map inside DNCC/DSCC (Inside Dhaka)
export const DHAKA_METRO_AREA_ALIASES: { name: string; bnName: string; cityCorp: "North" | "South" }[] = [
  { name: "Adabor", bnName: "আদাবর", cityCorp: "North" },
  { name: "Aftabnagar", bnName: "আফতাবনগর", cityCorp: "North" },
  { name: "Agargaon", bnName: "আগারগাঁও", cityCorp: "North" },
  { name: "Azimpur", bnName: "আজিমপুর", cityCorp: "South" },
  { name: "Badda", bnName: "বাড্ডা", cityCorp: "North" },
  { name: "Banani", bnName: "বনানী", cityCorp: "North" },
  { name: "Banani DOHS", bnName: "বনানী ডিওএইচএস", cityCorp: "North" },
  { name: "Banasree", bnName: "বনশ্রী", cityCorp: "South" },
  { name: "Bangshal", bnName: "বংশাল", cityCorp: "South" },
  { name: "Baridhara", bnName: "বারিধারা", cityCorp: "North" },
  { name: "Baridhara DOHS", bnName: "বারিধারা ডিওএইচএস", cityCorp: "North" },
  { name: "Basabo", bnName: "বাসাবো", cityCorp: "South" },
  { name: "Bashundhara", bnName: "বসুন্ধরা", cityCorp: "North" },
  { name: "Bashundhara R/A", bnName: "বসুন্ধরা আ/এ", cityCorp: "North" },
  { name: "Bhatara", bnName: "ভাটারা", cityCorp: "North" },
  { name: "Cantonment", bnName: "ক্যান্টনমেন্ট", cityCorp: "North" },
  { name: "Chawkbazar", bnName: "চকবাজার", cityCorp: "South" },
  { name: "Dakshin Khan", bnName: "দক্ষিণ খান", cityCorp: "North" },
  { name: "Elephant Road", bnName: "এলিফ্যান্ট রোড", cityCorp: "South" },
  { name: "Eskaton", bnName: "ইস্কাটন", cityCorp: "South" },
  { name: "Farmgate", bnName: "ফার্মগেট", cityCorp: "North" },
  { name: "Gendaria", bnName: "গেন্ডারিয়া", cityCorp: "South" },
  { name: "Green Road", bnName: "গ্রিন রোড", cityCorp: "South" },
  { name: "Hazaribagh", bnName: "হাজারীবাগ", cityCorp: "South" },
  { name: "Kadamtali", bnName: "কদমতলী", cityCorp: "South" },
  { name: "Kafrul", bnName: "কাফরুল", cityCorp: "North" },
  { name: "Kakrail", bnName: "কাকরাইল", cityCorp: "South" },
  { name: "Kalabagan", bnName: "কলাবাগান", cityCorp: "South" },
  { name: "Kallyanpur", bnName: "কল্যাণপুর", cityCorp: "North" },
  { name: "Kamrangirchar", bnName: "কামরাঙ্গীরচর", cityCorp: "South" },
  { name: "Kotwali", bnName: "কোতোয়ালী", cityCorp: "South" },
  { name: "Lalmatia", bnName: "লালমাটিয়া", cityCorp: "North" },
  { name: "Malibagh", bnName: "মালিবাগ", cityCorp: "South" },
  { name: "Mirpur DOHS", bnName: "মিরপুর ডিওএইচএস", cityCorp: "North" },
  { name: "Moghbazar", bnName: "মগবাজার", cityCorp: "South" },
  { name: "Mohakhali", bnName: "মহাখালী", cityCorp: "North" },
  { name: "Mohakhali DOHS", bnName: "মহাখালী ডিওএইচএস", cityCorp: "North" },
  { name: "Mugda", bnName: "মুগদা", cityCorp: "South" },
  { name: "Niketan", bnName: "নিকেতন", cityCorp: "North" },
  { name: "Nikunja", bnName: "নিকুঞ্জ", cityCorp: "North" },
  { name: "Pallabi", bnName: "পল্লবী", cityCorp: "North" },
  { name: "Paltan", bnName: "পল্টন", cityCorp: "South" },
  { name: "Panthapath", bnName: "পান্থপথ", cityCorp: "South" },
  { name: "Rampura", bnName: "রামপুরা", cityCorp: "North" },
  { name: "Shahbagh", bnName: "শাহবাগ", cityCorp: "South" },
  { name: "Shantinagar", bnName: "শান্তিনগর", cityCorp: "South" },
  { name: "Sher-e-Bangla Nagar", bnName: "শেরেবাংলা নগর", cityCorp: "North" },
  { name: "Shyamoli", bnName: "শ্যামলী", cityCorp: "North" },
  { name: "Shyampur", bnName: "শ্যামপুর", cityCorp: "South" },
  { name: "Turag", bnName: "তুরাগ", cityCorp: "North" },
  { name: "Uttar Khan", bnName: "উত্তর খান", cityCorp: "North" },
  { name: "Wari", bnName: "ওয়ারী", cityCorp: "South" },
  { name: "Zigatala", bnName: "জিগাতলা", cityCorp: "South" },
];

const DHAKA_THANA_BN: Record<string, string> = {
  Palton: "পল্টন",
  Sutrapur: "সূত্রাপুর",
  "New market": "নিউ মার্কেট",
  "Dhaka Cantt.": "ঢাকা ক্যান্টনমেন্ট",
  Mohammadpur: "মোহাম্মদপুর",
  "Tejgaon Industrial Area": "তেজগাঁও শিল্প এলাকা",
  Dhanmondi: "ধানমন্ডি",
  Lalbag: "লালবাগ",
  Gulshan: "গুলশান",
  Sabujbag: "সবুজবাগ",
  Tejgaon: "তেজগাঁও",
  Mirpur: "মিরপুর",
  Ramna: "রমনা",
  Khilgaon: "খিলগাঁও",
  Motijheel: "মতিঝিল",
  Khilkhet: "খিলক্ষেত",
  Uttara: "উত্তরা",
  Jatrabari: "যাত্রাবাড়ী",
  Demra: "ডেমরা",
};

const rawDivisions = extractTable<RawDivision>(divisionsRaw);
const rawDistricts = extractTable<RawDistrict>(districtsRaw);
const rawUpazilas = extractTable<RawUpazila>(upazilasRaw);
const rawDhakaThanas = dhakaCityThanasRaw as RawDhakaThana[];

export const BD_DIVISIONS: BdDivision[] = rawDivisions.map((d) => ({
  id: d.id,
  name: d.name,
  bnName: d.bn_name,
}));

const divisionById = new Map(BD_DIVISIONS.map((d) => [d.id, d]));

export const BD_DISTRICTS: BdDistrict[] = rawDistricts
  .map((d) => ({
    id: d.id,
    divisionId: d.division_id,
    divisionName: divisionById.get(d.division_id)?.name ?? "Dhaka",
    name: d.name,
    bnName: d.bn_name,
  }))
  .sort((a, b) => {
    if (a.name === "Dhaka") return -1;
    if (b.name === "Dhaka") return 1;
    return a.name.localeCompare(b.name);
  });

const DHAKA_DISTRICT = BD_DISTRICTS.find((d) => d.name === "Dhaka");
export const DHAKA_DISTRICT_ID = DHAKA_DISTRICT?.id ?? "47";

export const DHAKA_CITY_THANAS: BdAreaOption[] = rawDhakaThanas.map((t) => ({
  id: t.id,
  districtId: DHAKA_DISTRICT_ID,
  name: t.name,
  bnName: DHAKA_THANA_BN[t.name] ?? t.name,
  zoneCode: "dhaka_metro",
  groupLabel: t.cityCorporation.includes("North")
    ? "Dhaka North City (Inside Dhaka)"
    : "Dhaka South City (Inside Dhaka)",
}));

const DHAKA_ALIAS_OPTIONS: BdAreaOption[] = DHAKA_METRO_AREA_ALIASES.map((a, idx) => ({
  id: `dhaka_alias_${idx}`,
  districtId: DHAKA_DISTRICT_ID,
  name: a.name,
  bnName: a.bnName,
  zoneCode: "dhaka_metro",
  groupLabel:
    a.cityCorp === "North"
      ? "Dhaka North City (Inside Dhaka)"
      : "Dhaka South City (Inside Dhaka)",
}));

export const BD_UPAZILAS: BdAreaOption[] = rawUpazilas.map((u) => ({
  id: `upazila_${u.id}`,
  districtId: u.district_id,
  name: u.name,
  bnName: u.bn_name,
  // Per Task 3.2 default rule: Savar, Keraniganj, Dhamrai, Dohar, Nawabganj are Outside Dhaka
  zoneCode: "outside_dhaka",
  groupLabel:
    u.district_id === DHAKA_DISTRICT_ID
      ? "Dhaka District Upazila (Outside Dhaka City)"
      : "Upazila / Thana",
}));

const areasByDistrictId = new Map<string, BdAreaOption[]>();
for (const opt of [...DHAKA_CITY_THANAS, ...DHAKA_ALIAS_OPTIONS, ...BD_UPAZILAS]) {
  const list = areasByDistrictId.get(opt.districtId) ?? [];
  if (!list.some((existing) => existing.name.toLowerCase() === opt.name.toLowerCase())) {
    list.push(opt);
  }
  areasByDistrictId.set(opt.districtId, list);
}

// Keep Dhaka city areas sorted alphabetically first, followed by Dhaka outside upazilas
for (const [distId, list] of areasByDistrictId.entries()) {
  list.sort((a, b) => {
    if (a.zoneCode !== b.zoneCode) {
      return a.zoneCode === "dhaka_metro" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
  areasByDistrictId.set(distId, list);
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[.\-_/]/g, " ").replace(/\s+/g, " ");
}

const INSIDE_DHAKA_NORMALIZED = new Set<string>(
  [...DHAKA_CITY_THANAS, ...DHAKA_ALIAS_OPTIONS].flatMap((a) => [
    normalizeToken(a.name),
    normalizeToken(a.bnName),
  ]),
);

const OUTSIDE_DHAKA_UPAZILAS = new Set([
  "savar",
  "সাভার",
  "keraniganj",
  "কেরানীগঞ্জ",
  "dhamrai",
  "ধামরাই",
  "dohar",
  "দোহার",
  "nawabganj",
  "নবাবগঞ্জ",
]);

export function findDistrict(query: string): BdDistrict | null {
  const q = normalizeToken(query);
  if (!q) return null;
  // Support common legacy English spellings like Chittagong / Comilla / Bogra / Jessore / Barisal
  const legacyMap: Record<string, string> = {
    chittagong: "chattogram",
    comilla: "cumilla",
    bogra: "bogura",
    jessore: "jashore",
    barisal: "barishal",
  };
  const target = legacyMap[q] ?? q;
  return (
    BD_DISTRICTS.find(
      (d) => normalizeToken(d.name) === target || normalizeToken(d.bnName) === target,
    ) ?? null
  );
}

export function getAreasForDistrict(districtNameOrId: string): BdAreaOption[] {
  const byId = areasByDistrictId.get(districtNameOrId);
  if (byId) return byId;
  const dist = findDistrict(districtNameOrId);
  if (!dist) return [];
  return areasByDistrictId.get(dist.id) ?? [];
}

/**
 * Authoritative server-side delivery zone resolver (Task 3.2).
 * Never trusts client-submitted zone fees; derives zone strictly from delivery mode + district + area.
 */
export function resolveShippingZoneCodeForAddress(params: {
  district?: string | null;
  area?: string | null;
  deliveryMode?: "delivery" | "pickup" | null;
}): "dhaka_metro" | "outside_dhaka" | "store_pickup" {
  if (params.deliveryMode === "pickup") {
    return "store_pickup";
  }

  const dist = findDistrict(params.district ?? "");
  if (!dist || dist.id !== DHAKA_DISTRICT_ID) {
    return "outside_dhaka";
  }

  const areaNorm = normalizeToken(params.area ?? "");
  if (!areaNorm) {
    return "outside_dhaka";
  }

  if (OUTSIDE_DHAKA_UPAZILAS.has(areaNorm)) {
    return "outside_dhaka";
  }

  if (INSIDE_DHAKA_NORMALIZED.has(areaNorm)) {
    return "dhaka_metro";
  }

  // Match phrases like "Uttara Sector 7" or "Mirpur 10" or "Dhanmondi 27"
  for (const token of INSIDE_DHAKA_NORMALIZED) {
    if (token.length >= 4 && areaNorm.startsWith(`${token} `)) {
      return "dhaka_metro";
    }
  }

  return "outside_dhaka";
}
