/** ISO 3166-1 numeric codes used by world-atlas. */
export const CIVIL_LAW_IDS = new Set([
  "008", // Albania
  "012", // Algeria
  "024", // Angola
  "031", // Azerbaijan
  "032", // Argentina
  "040", // Austria
  "051", // Armenia
  "056", // Belgium
  "068", // Bolivia
  "070", // Bosnia and Herz.
  "076", // Brazil
  "100", // Bulgaria
  "112", // Belarus
  "116", // Cambodia
  "140", // Central African Rep.
  "148", // Chad
  "152", // Chile
  "156", // China
  "158", // Taiwan
  "170", // Colombia
  "178", // Congo
  "180", // Dem. Rep. Congo
  "188", // Costa Rica
  "191", // Croatia
  "192", // Cuba
  "203", // Czechia
  "204", // Benin
  "208", // Denmark
  "214", // Dominican Rep.
  "218", // Ecuador
  "222", // El Salvador
  "226", // Eq. Guinea
  "231", // Ethiopia
  "233", // Estonia
  "246", // Finland
  "250", // France
  "262", // Djibouti
  "266", // Gabon
  "268", // Georgia
  "276", // Germany
  "300", // Greece
  "320", // Guatemala
  "324", // Guinea
  "332", // Haiti
  "340", // Honduras
  "348", // Hungary
  "352", // Iceland
  "360", // Indonesia
  "380", // Italy
  "384", // Côte d'Ivoire
  "392", // Japan
  "398", // Kazakhstan
  "410", // South Korea
  "417", // Kyrgyzstan
  "418", // Laos
  "422", // Lebanon
  "428", // Latvia
  "434", // Libya
  "440", // Lithuania
  "442", // Luxembourg
  "450", // Madagascar
  "466", // Mali
  "478", // Mauritania
  "484", // Mexico
  "496", // Mongolia
  "498", // Moldova
  "499", // Montenegro
  "504", // Morocco
  "508", // Mozambique
  "528", // Netherlands
  "558", // Nicaragua
  "562", // Niger
  "578", // Norway
  "591", // Panama
  "600", // Paraguay
  "604", // Peru
  "616", // Poland
  "620", // Portugal
  "624", // Guinea-Bissau
  "642", // Romania
  "643", // Russia
  "686", // Senegal
  "688", // Serbia
  "703", // Slovakia
  "704", // Vietnam
  "705", // Slovenia
  "724", // Spain
  "740", // Suriname
  "752", // Sweden
  "756", // Switzerland
  "760", // Syria
  "762", // Tajikistan
  "764", // Thailand
  "768", // Togo
  "788", // Tunisia
  "792", // Turkey
  "795", // Turkmenistan
  "804", // Ukraine
  "807", // Macedonia
  "818", // Egypt
  "854", // Burkina Faso
  "858", // Uruguay
  "860", // Uzbekistan
  "862", // Venezuela
]);

export const MIXED_LAW_IDS = new Set([
  "072", // Botswana
  "120", // Cameroon
  "124", // Canada
  "144", // Sri Lanka
  "196", // Cyprus
  "376", // Israel
  "426", // Lesotho
  "470", // Malta
  "480", // Mauritius
  "516", // Namibia
  "608", // Philippines
  "710", // South Africa
  "716", // Zimbabwe
  "748", // eSwatini
]);

export const CIVIL_LAW_NAMES = new Set(["Kosovo"]);
export const MIXED_LAW_NAMES = new Set(["N. Cyprus"]);

export type LawKind = "civil" | "mixed" | "other";

export function classifyCountry(id: string | undefined, name: string | undefined): LawKind {
  if (name && CIVIL_LAW_NAMES.has(name)) return "civil";
  if (name && MIXED_LAW_NAMES.has(name)) return "mixed";
  if (id && CIVIL_LAW_IDS.has(id)) return "civil";
  if (id && MIXED_LAW_IDS.has(id)) return "mixed";
  return "other";
}
