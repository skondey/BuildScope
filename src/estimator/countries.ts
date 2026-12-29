// Countries and territories for project location. Suggestions (currency, walls, roof) are defaults
// the user can change; they never claim that prices exist for the country.
export type RegionName = 'Africa' | 'Europe' | 'Asia' | 'North America and Caribbean' | 'South America' | 'Oceania and Pacific islands';
export type WallType = 'blocks' | 'bricks' | 'timber';
export type RoofType = 'metal' | 'tiles' | 'shingles' | 'slab';

const split = (s: string) => s.trim().split(/\s+/);

export const REGIONS: Record<RegionName, string[]> = {
  Africa: split('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW RE YT SH EH'),
  Europe: split('AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA FO GI GG IM JE AX SJ'),
  Asia: split('AF AM AZ BH BD BT BN KH CN GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE HK MO'),
  'North America and Caribbean': split('US CA MX GT BZ SV HN NI CR PA CU DO HT JM BS BB TT AG DM GD KN LC VC PR VI VG KY BM AI MS TC AW CW SX BQ BL MF GP MQ GL PM'),
  'South America': split('AR BO BR CL CO EC GY PY PE SR UY VE FK GF'),
  'Oceania and Pacific islands': split('AU NZ FJ PG SB VU WS TO KI TV NR PW MH FM NC PF CK NU TK WF AS GU MP NF PN'),
};

const CURRENCY_BY_COUNTRY: Record<string, string> = Object.fromEntries(split(`
DZ:DZD AO:AOA BJ:XOF BW:BWP BF:XOF BI:BIF CV:CVE CM:XAF CF:XAF TD:XAF KM:KMF CG:XAF CD:CDF CI:XOF DJ:DJF EG:EGP GQ:XAF ER:ERN SZ:SZL ET:ETB GA:XAF GM:GMD GH:GHS GN:GNF GW:XOF KE:KES LS:LSL LR:LRD LY:LYD MG:MGA MW:MWK ML:XOF MR:MRU MU:MUR MA:MAD MZ:MZN NA:NAD NE:XOF NG:NGN RW:RWF ST:STN SN:XOF SC:SCR SL:SLE SO:SOS ZA:ZAR SS:SSP SD:SDG TZ:TZS TG:XOF TN:TND UG:UGX ZM:ZMW ZW:USD RE:EUR YT:EUR SH:SHP EH:MAD
AL:ALL AD:EUR AT:EUR BY:BYN BE:EUR BA:BAM BG:EUR HR:EUR CY:EUR CZ:CZK DK:DKK EE:EUR FI:EUR FR:EUR DE:EUR GR:EUR HU:HUF IS:ISK IE:EUR IT:EUR LV:EUR LI:CHF LT:EUR LU:EUR MT:EUR MD:MDL MC:EUR ME:EUR NL:EUR MK:MKD NO:NOK PL:PLN PT:EUR RO:RON RU:RUB SM:EUR RS:RSD SK:EUR SI:EUR ES:EUR SE:SEK CH:CHF UA:UAH GB:GBP VA:EUR FO:DKK GI:GIP GG:GBP IM:GBP JE:GBP AX:EUR SJ:NOK
AF:AFN AM:AMD AZ:AZN BH:BHD BD:BDT BT:BTN BN:BND KH:KHR CN:CNY GE:GEL IN:INR ID:IDR IR:IRR IQ:IQD IL:ILS JP:JPY JO:JOD KZ:KZT KW:KWD KG:KGS LA:LAK LB:LBP MY:MYR MV:MVR MN:MNT MM:MMK NP:NPR KP:KPW OM:OMR PK:PKR PS:ILS PH:PHP QA:QAR SA:SAR SG:SGD KR:KRW LK:LKR SY:SYP TW:TWD TJ:TJS TH:THB TL:USD TR:TRY TM:TMT AE:AED UZ:UZS VN:VND YE:YER HK:HKD MO:MOP
US:USD CA:CAD MX:MXN GT:GTQ BZ:BZD SV:USD HN:HNL NI:NIO CR:CRC PA:PAB CU:CUP DO:DOP HT:HTG JM:JMD BS:BSD BB:BBD TT:TTD AG:XCD DM:XCD GD:XCD KN:XCD LC:XCD VC:XCD PR:USD VI:USD VG:USD KY:KYD BM:BMD AI:XCD MS:XCD TC:USD AW:AWG CW:ANG SX:ANG BQ:USD BL:EUR MF:EUR GP:EUR MQ:EUR GL:DKK PM:EUR
AR:ARS BO:BOB BR:BRL CL:CLP CO:COP EC:USD GY:GYD PY:PYG PE:PEN SR:SRD UY:UYU VE:VES FK:FKP GF:EUR
AU:AUD NZ:NZD FJ:FJD PG:PGK SB:SBD VU:VUV WS:WST TO:TOP KI:AUD TV:AUD NR:AUD PW:USD MH:USD FM:USD NC:XPF PF:XPF CK:NZD NU:NZD TK:NZD WF:XPF AS:USD GU:USD MP:USD NF:AUD PN:NZD
`).map((pair) => pair.split(':') as [string, string]));

const TIMBER_WALLS = new Set(split('US CA AU NZ SE NO FI'));
const BRICK_WALLS = new Set(split('IN PK BD LK NP'));
const SHINGLE_ROOFS = new Set(split('US CA'));
const SLAB_ROOFS = new Set(split('SA AE QA KW BH OM IQ JO LB IL IR SY YE EG DZ MA TN LY IN PK BD LK NP AF PS'));
const TILE_ROOFS = new Set(split('SE NO FI TH CN JP KR VN TW MX GT HN SV NI CR PA CO VE EC PE BO CL AR UY PY BR'));

export interface Country { code: string; name: string; region: RegionName; currency: string; walls: WallType; roof: RoofType; units: 'metric' | 'imperial' }

const regionOf = (code: string): RegionName => (Object.keys(REGIONS) as RegionName[]).find((r) => REGIONS[r].includes(code)) ?? 'Africa';

let names: Intl.DisplayNames | null = null;
const nameOf = (code: string) => { try { names ??= new Intl.DisplayNames(['en'], { type: 'region' }); return names.of(code) ?? code; } catch { return code; } };

function build(code: string): Country {
  const region = regionOf(code);
  const walls: WallType = TIMBER_WALLS.has(code) ? 'timber' : BRICK_WALLS.has(code) || (region === 'Europe' && code !== 'IS') ? 'bricks' : 'blocks';
  const roof: RoofType = SHINGLE_ROOFS.has(code) ? 'shingles' : SLAB_ROOFS.has(code) ? 'slab' : TILE_ROOFS.has(code) || region === 'Europe' ? 'tiles' : 'metal';
  return { code, name: nameOf(code), region, currency: CURRENCY_BY_COUNTRY[code] ?? 'USD', walls, roof, units: code === 'US' ? 'imperial' : 'metric' };
}

export const ALL_COUNTRIES: Country[] = (Object.values(REGIONS).flat()).map(build);
export const COUNTRIES_BY_CODE = new Map(ALL_COUNTRIES.map((c) => [c.code, c]));
export const getCountry = (code: string): Country | undefined => COUNTRIES_BY_CODE.get(code);

/** Countries grouped by region and sorted by name, ready for a grouped dropdown. */
export function countriesByRegion(): Array<{ region: RegionName; countries: Country[] }> {
  return (Object.keys(REGIONS) as RegionName[]).map((region) => ({ region, countries: ALL_COUNTRIES.filter((c) => c.region === region).sort((a, b) => a.name.localeCompare(b.name)) }));
}
