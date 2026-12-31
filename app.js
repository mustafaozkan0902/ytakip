import { db, isFirebaseInitialized, doc, setDoc, onSnapshot } from './firebase-config.js';

const STORAGE_KEY = 'retroshift_youtube_tracker_multichannel_v1';
const CHANNELS_STORAGE_KEY = 'retroshift_youtube_channels_v1';
const ACTIVE_CHANNEL_KEY = 'retroshift_youtube_active_channel_v1';
const MULTI_VIDEOS_STORAGE_KEY = 'ytakip_multi_videos_v1';
const MULTI_META_STORAGE_KEY = 'ytakip_multi_meta_v1';
const MONTHLY_RATES_STORAGE_KEY = 'ytakip_monthly_rates_v1';
const AUTH_STORAGE_KEY = 'ytakip_auth_token_v1';
const EXPECTED_AUTH_HASH = '6e5f59abdf8a7953a2ea21fa07bde40e11301df9eed8048ae7bd3aab58ef770d';
const FIRESTORE_DOC_ID = 'youtube_video_takip';

// Masaüstündeki "Multi Youtube" klasöründeki 10 kanal (TSİ yükleme saatine göre sıralı)
const MULTI_CHANNELS = [
  { code: 'TR', flag: '🇹🇷', name: 'Geçmişin Arşivi', handle: '@GecmisinArsiviTR', tsi: '18:00', window: '18:00–19:30 TSİ' },
  { code: 'FI', flag: '🇫🇮', name: 'Menneisyyden Arkisto', handle: '@MenneisyydenArkistoFI', tsi: '18:30', window: '18:30–20:00 TSİ' },
  { code: 'SV', flag: '🇸🇪', name: 'Det Förflutnas Arkiv', handle: '@DetForflutnasArkivSV', tsi: '19:00', window: '19:00–20:30 TSİ' },
  { code: 'NO', flag: '🇳🇴', name: 'Fortidens Arkiv', handle: '@FortidensArkivNO', tsi: '19:00', window: '19:00–20:30 TSİ' },
  { code: 'NL', flag: '🇳🇱', name: 'Dossier Verleden', handle: '@DossierVerledenNL', tsi: '19:30', window: '19:30–21:00 TSİ' },
  { code: 'FR', flag: '🇫🇷', name: 'Archives du Passé', handle: '@ArchivesDuPasseFR', tsi: '20:00', window: '20:00–21:30 TSİ' },
  { code: 'IT', flag: '🇮🇹', name: 'Archivi del Passato', handle: '@ArchiviDelPassatoIT', tsi: '20:00', window: '20:00–21:30 TSİ' },
  { code: 'PT', flag: '🇵🇹', name: 'Arquivos do Passado', handle: '@ArquivosDoPassadoPT', tsi: '21:00', window: '21:00–22:30 TSİ' },
  { code: 'ES', flag: '🇪🇸', name: 'Archivos del Pasado', handle: '@ArchivosDelPasadoOficial', tsi: '21:30', window: '21:30–23:00 TSİ' },
  { code: 'EN', flag: '🇺🇸', name: 'Archives of the Past', handle: '@ArchivesOfThePastEN', tsi: '22:00', window: '22:00–00:00 TSİ' }
];

function createEmptyMultiFlags() {
  const obj = {};
  MULTI_CHANNELS.forEach(c => { obj[c.code] = false; });
  return obj;
}

function createDefaultMultiMeta() {
  const obj = {};
  MULTI_CHANNELS.forEach(c => {
    obj[c.code] = { phoneVerified: false, phoneNumber: '', emailNote: '', notes: '' };
  });
  return obj;
}

function createEmptyMultiAds() {
  const obj = {};
  MULTI_CHANNELS.forEach(c => {
    obj[c.code] = { enabled: false, amountTL: 0, month: '' };
  });
  return obj;
}

const DEFAULT_MULTI_VIDEOS = [
  {
    id: 'mv_1',
    number: 1,
    title: '18 Mart 1945 — 37 Me 262 vs 1.221 Amerikan Bombardıman Uçağı (Skyway Chariot)',
    subtitle: 'When 37 German Jets Ambushed 1,221 American Bombers Over Berlin • 5:55',
    publishDate: '2026-12-29',
    notes: '10 dil paketi hazır (08_coklu_dil_kanallari)',
    edits: createEmptyMultiFlags(),
    uploads: createEmptyMultiFlags(),
    ads: createEmptyMultiAds()
  }
];

async function sha256Hex(message) {
  if (window.crypto && window.crypto.subtle) {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback pure-JS SHA-256 for file:// contexts without crypto.subtle
  function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
  const mathPow = Math.pow, maxWord = mathPow(2, 32);
  let result = '';
  const words = [], asciiBitLength = message.length * 8;
  let hash = [], k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  message += '\x80';
  while ((message.length % 64) - 56) message += '\x00';
  for (let i = 0; i < message.length; i++) {
    const j = message.charCodeAt(i);
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16)), oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
        (w[i] = i < 16 ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

const DEFAULT_CHANNELS = [
  { id: 'ch_retroshift', name: 'Retro Shift', defaultTime: '03:00' },
  { id: 'ch_retroshift_shorts', name: 'Retro Shift Shorts', defaultTime: '20:00' },
  { id: 'ch_kanal2', name: 'Akte_Vergange', defaultTime: '19:00' }
];

const INITIAL_VIDEOS_1_TO_30 = [
  { number: 1, yearEra: '1975 NYC Cab Driver', title: 'What If You Were a 1970s NYC Cab Driver?', script: true, images: true, elevenlabs: true, music: true, capcut: true, youtubeUpload: true, publishStatus: 'published' },
  { number: 2, yearEra: '1968 Detroit Auto', title: 'What Was a 1968 Detroit Auto Shift Really Like?', script: true, images: true, elevenlabs: true, music: true, capcut: true, youtubeUpload: true, publishStatus: 'published' },
  { number: 3, yearEra: '1985 Wall Street', title: 'What If You Were a 1980s Wall Street Junior Broker?', script: true, images: true, elevenlabs: true, music: true, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 4, yearEra: '1718 Pirate Ship', title: 'What Was It ACTUALLY Like on an 18th-Century Pirate Ship?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 5, yearEra: '1665 Plague Doctor', title: 'What If You Were a 1665 London Plague Doctor?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 6, yearEra: '1912 Titanic Stoker', title: 'What If You Were a Titanic Boiler Room Stoker?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 7, yearEra: '1888 Jack the Ripper', title: 'What If You Were a Jack the Ripper Beat Cop in Whitechapel?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 8, yearEra: '1876 Deadwood Saloon', title: 'What If You Were a Saloon Bartender in Deadwood?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 9, yearEra: '80 AD Roman Gladiator', title: 'What If You Were a Roman Gladiator in the Colosseum?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 10, yearEra: '1605 Edo Samurai', title: 'What If You Were a Night Watchman in Samurai Edo?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 11, yearEra: '1849 California Gold Rush', title: 'What If You Were a Forty-Niner in the California Gold Rush?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 12, yearEra: '1845 Nantucket Whaleship', title: 'What Was It ACTUALLY Like on a 19th-Century Whaling Ship?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 13, yearEra: '1986 Chernobyl Control Room', title: 'What If You Were in the Chernobyl Control Room on April 26, 1986?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 14, yearEra: '1793 French Revolution', title: "What Was It Like as the Executioner's Assistant at the Guillotine?", script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 15, yearEra: '1916 Somme Trench Runner', title: 'What If You Were a Trench Runner in World War I?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 16, yearEra: '1931 Empire State Riveter', title: 'What Was a Day as an Empire State Building "Sky Boy" Riveter?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 17, yearEra: '1928 Chicago Speakeasy', title: 'What Was a Shift as an Al Capone Speakeasy Bartender?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 18, yearEra: '1944 Normandy D-Day Pilot', title: 'What Was It Like in the Cockpit of a D-Day C-47 Paratrooper Drop?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 19, yearEra: '1978 South Bronx Firefighter', title: 'What Was a 1970s South Bronx Firefighter Shift?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 20, yearEra: '1510 Venetian Galley Oarsman', title: 'What It Was Like as a Venetian Galley Oarsman', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 21, yearEra: '1943 German U-Boat', title: 'What Was Life Like Inside a WWII German U-Boat?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 22, yearEra: '1883 Brooklyn Bridge Caisson', title: 'What Was It Like Building the Brooklyn Bridge Caissons?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 23, yearEra: '1869 Nitroglycerin Blaster', title: 'What Was a Day as a Nitroglycerin Blaster on the Railroad?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 24, yearEra: '1977 NYC Blackout Patrol', title: 'What If You Were an NYPD Officer During the 1977 Blackout?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 25, yearEra: '1906 SF Earthquake', title: "What Was a Firefighter's Shift During the 1906 Earthquake?", script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 26, yearEra: '1969 Apollo 11 Mission Control', title: 'What If You Were in NASA Mission Control During Apollo 11?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 27, yearEra: '1991 Kuwait Oil Fires', title: 'What Was It Like Putting Out 600 Blazing Kuwait Oil Wells?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 28, yearEra: '1898 Klondike Gold Rush', title: 'What Was It Like Digging Frozen Gravel in the Klondike?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 29, yearEra: '1942 Stalingrad Factory', title: 'What If You Fought Inside the Stalingrad Tractor Factory?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' },
  { number: 30, yearEra: '1962 Alcatraz Escape', title: 'What If You Were on the 1962 Alcatraz Midnight Escape Raft?', script: true, images: true, elevenlabs: false, music: false, capcut: false, youtubeUpload: false, publishStatus: 'draft' }
];

// Retro Shift 31'den 65'e kadar videolar: 31. video 17.11.2026'da başlayıp her gün 1 video (Saat 03:00), Senaryo ve Görseller Tamam
const VIDEOS_31_TO_65 = [
  { number: 31, publishDate: '2026-11-17', yearEra: '1773 Boston Tea Party / Video31_1773_BostonTeaParty', title: 'What If You Were on the Docks During the 1773 Boston Tea Party?' },
  { number: 32, publishDate: '2026-11-18', yearEra: '1863 Gettysburg Surgeon / Video32_1863_GettysburgSurgeon', title: "What Was a Union Field Hospital Surgeon's 24-Hour Shift at Gettysburg?" },
  { number: 33, publishDate: '2026-11-19', yearEra: '1937 Hindenburg Disaster / Video33_1937_HindenburgDisaster', title: 'What If You Were a Rigger Inside the 1937 Hindenburg Disaster?' },
  { number: 34, publishDate: '2026-11-20', yearEra: '1588 Armada Fire Ship / Video34_1588_ArmadaFireShip', title: 'What It Was Like Aboard an English Galleon Fighting the Spanish Armada' },
  { number: 35, publishDate: '2026-11-21', yearEra: '1980 Mount St. Helens / Video35_1980_MountStHelens', title: 'What If You Were at Mount St. Helens on the Morning of May 18, 1980?' },
  { number: 36, publishDate: '2026-11-22', yearEra: '1934 Hoover Dam High Scaler / Video36_1934_HooverDamHighScaler', title: 'What If You Were a Hoover Dam "High Scaler" Hanging by a Rope?' },
  { number: 37, publishDate: '2026-11-23', yearEra: '1871 Great Chicago Fire / Video37_1871_GreatChicagoFire', title: 'What If You Were on Duty When the 1871 Great Chicago Fire Broke Out?' },
  { number: 38, publishDate: '2026-11-24', yearEra: '1940 London Blitz Warden / Video38_1940_LondonBlitzWarden', title: 'What Was a Night Shift as a 1940 London Blitz Air Raid Warden?' },
  { number: 39, publishDate: '2026-11-25', yearEra: '1881 Tombstone O.K. Corral / Video39_1881_TombstoneOKCorral', title: 'What Was It Like as a Stable Hand During the O.K. Corral Shootout?' },
  { number: 40, publishDate: '2026-11-26', yearEra: '1889 Johnstown Flood / Video40_1889_JohnstownFlood', title: "What Was the Telegraph Operator's Shift When the Johnstown Dam Broke?" },
  { number: 41, publishDate: '2026-11-27', yearEra: '1911 Triangle Shirtwaist Fire / Video41_1911_TriangleShirtwaistFire', title: 'What Was It Like Inside the 1911 Triangle Shirtwaist Factory Shift?' },
  { number: 42, publishDate: '2026-11-28', yearEra: '1895 Chicago Meatpacking / Video42_1895_ChicagoMeatpacking', title: "What Was a Shift in Upton Sinclair's 1895 Chicago Meatpacking Stockyards?" },
  { number: 43, publishDate: '2026-11-29', yearEra: '1854 Crimean War Scutari / Video43_1854_CrimeanWarScutari', title: 'What If You Worked as an Orderly Under Florence Nightingale in Scutari?' },
  { number: 44, publishDate: '2026-11-30', yearEra: '1846 Donner Party Pioneer / Video44_1846_DonnerPartyPioneer', title: 'What Was It Like Trapped in the Sierra Nevada Snow with the Donner Party?' },
  { number: 45, publishDate: '2026-12-01', yearEra: '1970 Apollo 13 Rescue / Video45_1970_Apollo13Rescue', title: 'What If You Were an Engineer in Houston During the Apollo 13 Rescue?' },
  { number: 46, publishDate: '2026-12-02', yearEra: '1941 Pearl Harbor Gunner / Video46_1941_PearlHarborGunner', title: "What Was a Machine Gunner's Shift on the USS West Virginia at Pearl Harbor?" },
  { number: 47, publishDate: '2026-12-03', yearEra: '1935 Dust Bowl Black Sunday / Video47_1935_DustBowlBlackSunday', title: 'What Was It ACTUALLY Like on an Oklahoma Dust Bowl Farm on Black Sunday?' },
  { number: 48, publishDate: '2026-12-04', yearEra: '1925 Nome Serum Run / Video48_1925_NomeSerumRun', title: "What Was a Dog Sled Musher's Shift on the 1925 Serum Run to Nome?" },
  { number: 49, publishDate: '2026-12-05', yearEra: '1943 Bletchley Park Enigma / Video49_1943_BletchleyParkEnigma', title: 'What If You Were a Codebreaker Operating the Enigma Bombe at Bletchley Park?' },
  { number: 50, publishDate: '2026-12-06', yearEra: '79 AD Pompeii Fleet Evacuation / Video50_79AD_PompeiiFleetEvacuation', title: 'What If You Were a Roman Sailor Evacuating Pompeii During Mount Vesuvius?' },
  { number: 51, publishDate: '2026-12-07', yearEra: '1945 Okinawa Kamikaze Radar / Video51_1945_OkinawaKamikazeRadar', title: 'What Was It Like in a US Navy Destroyer Radar Room Under Kamikaze Attack?' },
  { number: 52, publishDate: '2026-12-08', yearEra: '1923 Prohibition Rum Runner / Video52_1923_ProhibitionRumRunner', title: 'What Was a Shift as a 1923 Prohibition Rum-Runner Speedboat Pilot?' },
  { number: 53, publishDate: '2026-12-09', yearEra: '1885 Paris Sewer Inspector / Video53_1885_ParisSewerInspector', title: 'What If You Were a Paris Sewer Inspector Beneath the Victorian Boulevards?' },
  { number: 54, publishDate: '2026-12-10', yearEra: '1948 Berlin Airlift Pilot / Video54_1948_BerlinAirliftPilot', title: "What Was a Cargo Pilot's 24-Hour Shift in the 1948 Berlin Airlift?" },
  { number: 55, publishDate: '2026-12-11', yearEra: '1850 Victorian Coal Mine Trapper / Video55_1850_VictorianCoalMineTrapper', title: 'What It Was Like as a Child Coal Mine "Trapper" in Victorian Britain' },
  { number: 56, publishDate: '2026-12-12', yearEra: '1955 Nevada Atomic Test / Video56_1955_NevadaAtomicTest', title: 'What If You Were a Soldier in the Trenches During a 1955 Atomic Bomb Test?' },
  { number: 57, publishDate: '2026-12-13', yearEra: '1927 Lindbergh Transatlantic / Video57_1927_LindberghTransatlantic', title: "What Was Charles Lindbergh's 33-Hour Solo Transatlantic Cockpit Shift?" },
  { number: 58, publishDate: '2026-12-14', yearEra: '1989 Berlin Wall Fall / Video58_1989_BerlinWallFall', title: 'What If You Guarded the Berlin Wall the Night It Fell? (Nov 9, 1989)' },
  { number: 59, publishDate: '2026-12-15', yearEra: '1962 Cuban Missile Crisis U-2 / Video59_1962_CubanMissileCrisisU2', title: "What Was a U-2 Spy Plane Pilot's Shift Flying Over Cuba in 1962?" },
  { number: 60, publishDate: '2026-12-16', yearEra: '1982 North Sea Saturation Diver / Video60_1982_NorthSeaSaturationDiver', title: 'What It Was ACTUALLY Like as a 1982 North Sea Deep Saturation Diver' },
  { number: 61, publishDate: '2026-12-17', yearEra: '1974 Formula 1 Mechanic / Video61_1974_Formula1Mechanic', title: "What Was a Ferrari Pit Mechanic's Shift in the Deadliest Era of F1?" },
  { number: 62, publishDate: '2026-12-18', yearEra: '1973 Alaska Pipeline Welder / Video62_1973_AlaskaPipelineWelder', title: 'What Was It Like Building the Trans-Alaska Pipeline in -50°F Winter?' },
  { number: 63, publishDate: '2026-12-19', yearEra: '1942 Midway Torpedo Gunner / Video63_1942_MidwayTorpedoGunner', title: "What Was a Torpedo Bomber Gunner's Shift at the Battle of Midway?" },
  { number: 64, publishDate: '2026-12-20', yearEra: '1979 Three Mile Island Meltdown / Video64_1979_ThreeMileIslandMeltdown', title: "What Was the Nuclear Control Operator's Shift During Three Mile Island?" },
  { number: 65, publishDate: '2026-12-21', yearEra: '1899 Paris Moulin Rouge / Video65_1899_ParisMoulinRouge', title: 'What Was It Like Working Backstage at the Moulin Rouge in 1899 Paris?' }
];

// Retro Shift 66'dan 75'e kadar videolar: 22.12.2026'dan başlayarak her gün 1 video (Saat 03:00), Senaryo + Görseller + ElevenLabs Tamam (#66 Müzik de Tamam)
const VIDEOS_66_TO_75 = [
  { number: 66, publishDate: '2026-12-22', yearEra: "122 AD Hadrian's Wall Legionary / Video66_122AD_HadriansWallLegionary", title: "What Was a Shift as a Roman Legionary on Hadrian's Wall? (122 AD POV)", music: true },
  { number: 67, publishDate: '2026-12-23', yearEra: '1560 Ottoman Istanbul Night Watch / Video67_1560_OttomanIstanbulNightWatch', title: 'What Was a Shift as an Ottoman Night Watchman in 1560 Istanbul? (POV)', music: false },
  { number: 68, publishDate: '2026-12-24', yearEra: '64 AD Great Fire of Rome Vigiles / Video68_64AD_GreatFireOfRomeVigiles', title: 'What Was a Shift as a Roman Firefighter During the Great Fire of Rome? (64 AD POV)', music: false },
  { number: 69, publishDate: '2026-12-25', yearEra: '1453 Ottoman Siege Sapper Constantinople / Video69_1453_OttomanSiegeSapperConstantinople', title: 'What Was a Shift as an Ottoman Siege Sapper Tunneling Beneath Constantinople? (1453 POV)', music: false },
  { number: 70, publishDate: '2026-12-26', yearEra: '1300 BC Egyptian Embalmer / Video70_1300BC_EgyptianEmbalmerHouseOfTheDead', title: 'What Was a Shift as an Ancient Egyptian Embalmer in the House of the Dead? (1300 BC POV)', music: false },
  { number: 71, publishDate: '2026-12-27', yearEra: '480 BC Spartan Hoplite Thermopylae / Video71_480BC_SpartanHopliteThermopylae', title: 'What Was a Shift as a Spartan Hoplite at Thermopylae? (480 BC POV)', music: false },
  { number: 72, publishDate: '2026-12-28', yearEra: '1590 Topkapı Palace Bostancı Guard / Video72_1590_TopkapiPalaceBostanciGuard', title: 'What Was a Shift as an Ottoman Palace Guard (Bostancı) in Topkapı? (1590 POV)', music: false },
  { number: 73, publishDate: '2026-12-29', yearEra: '100 AD Roman Baths Furnace Slave / Video73_100AD_RomanBathsFurnaceSlave', title: 'What Was a Shift as a Roman Hypocaust Furnace Slave Beneath the Baths? (100 AD POV)', music: false },
  { number: 74, publishDate: '2026-12-30', yearEra: '870 AD Viking Longship North Sea / Video74_870AD_VikingLongshipNorthSea', title: 'What Was a Shift on a Viking Longship Crossing the North Sea in a Gale? (870 AD POV)', music: false },
  { number: 75, publishDate: '2026-12-31', yearEra: '1526 Ottoman Mohács Janissary Gunner / Video75_1526_OttomanMohacsJanissaryGunner', title: 'What Was a Shift as an Ottoman Janissary Gunner at the Battle of Mohács? (1526 POV)', music: false }
];

// akte_vergange kanalı 7'den 20'ye kadar videolar: 6. video 13.12.2026 Pazar 19:00'da olduğu için 7. video 20.12.2026 Pazar 19:00'dan itibaren her Pazar 19:00
const AKTE_VIDEOS_7_TO_20 = [
  {
    number: 7,
    publishDate: '2026-12-20',
    yearEra: 'Voynich El Yazması: Hiçbir Bilgisayarın Çözemediği Kitap',
    title: 'Das Voynich-Manuskript: Das Buch, das kein Computer entschlüsseln kann'
  },
  {
    number: 8,
    publishDate: '2026-12-27',
    yearEra: 'Roanoke Kolonisinin Kayboluşu: 115 İnsan Nereye Gitti?',
    title: 'Das Verschwinden der Kolonie Roanoke: Wohin gingen 115 Menschen?'
  },
  {
    number: 9,
    publishDate: '2027-01-03',
    yearEra: 'Aslında Var Olmaması Gereken 5 Arkeolojik Buluntu',
    title: '5 archäologische Funde, die es eigentlich nicht geben dürfte'
  },
  {
    number: 10,
    publishDate: '2027-01-10',
    yearEra: "Göbeklitepe'nin Sırrı: Dünyanın İlk Tapınağını Kim İnşa Etti?",
    title: 'Das Geheimnis von Göbeklitepe: Wer baute den ersten Tempel der Welt?'
  },
  {
    number: 11,
    publishDate: '2027-01-17',
    yearEra: '1518 Dans Vebası: Yüzlerce İnsan Neden Ölünceye Kadar Dans Etti?',
    title: 'Die Tanzplage von 1518: Warum tanzten Hunderte Menschen bis zum Tod?'
  },
  {
    number: 12,
    publishDate: '2027-01-24',
    yearEra: 'Stanford Hapishane Deneyi: İyi İnsanlar Ne Kadar Hızlı Kötüleşir?',
    title: 'Das Stanford-Gefängnis-Experiment: Wie schnell gute Menschen böse werden'
  },
  {
    number: 13,
    publishDate: '2027-01-31',
    yearEra: 'Tapınak Şövalyelerinin Yükselişi ve Çöküşü',
    title: 'Der Aufstieg und Fall der Tempelritter: Die Geheimorganisation'
  },
  {
    number: 14,
    publishDate: '2027-02-07',
    yearEra: 'Cadı Avının Psikolojisi: Korku Bütün Şehirleri Nasıl Yok Etti?',
    title: 'Die Psychologie der Hexenjagd: Wie Angst ganze Städte zerstörte'
  },
  {
    number: 15,
    publishDate: '2027-02-14',
    yearEra: 'Yazsız Yıl 1816: Bir Yanardağ Dünyayı Nasıl Açlığa Sürükledi?',
    title: 'Das Jahr ohne Sommer (1816): Als die Welt fast verhungerte'
  },
  {
    number: 16,
    publishDate: '2027-02-21',
    yearEra: "Pompeii'nin Son 24 Saati: Taşlaşmış Bedenler Ne Anlatıyor?",
    title: 'Die letzten 24 Stunden von Pompeji: Was die Versteinerten verraten'
  },
  {
    number: 17,
    publishDate: '2027-02-28',
    yearEra: 'Tunç Çağı Çöküşü: Tüm Medeniyetler Aynı Anda Nasıl Yok Oldu?',
    title: 'Der Zusammenbruch der Bronzezeit: Als alle Zivilisationen untergingen'
  },
  {
    number: 18,
    publishDate: '2027-03-07',
    yearEra: "Paskalya Adası'nın Yasak Tarihi: Orada Gerçekten Ne Oldu?",
    title: 'Die verbotene Geschichte der Osterinsel: Was passierte wirklich?'
  },
  {
    number: 19,
    publishDate: '2027-03-14',
    yearEra: 'Çernobil: Patlamadan Sonraki İlk 60 Dakika',
    title: 'Tschernobyl: Die ersten 60 Minuten nach der Explosion'
  },
  {
    number: 20,
    publishDate: '2027-03-21',
    yearEra: "Paris'in Unutulmuş Yeraltı Mezarları: 6 Milyon Ölünün İmparatorluğu",
    title: 'Die vergessenen Katakomben von Paris: Das Reich der 6 Millionen Toten'
  },
  {
    number: 21,
    publishDate: '2027-03-28',
    yearEra: 'Dyatlov Geçidi Vakası (1959): 9 Öğrenciyi -30 Derecede Çıplak Ölüme Ne Sürükledi?',
    title: 'Das Dyatlov-Pass-Unglück (1959): Was trieb 9 Studenten nackt in den Tod?'
  },
  {
    number: 22,
    publishDate: '2027-04-04',
    yearEra: "Antik Mısır'da Neden 24 Saat Bile Hayatta Kalamazdın?",
    title: 'Warum du keine 24 Stunden im Alten Ägypten überleben würdest'
  },
  {
    number: 23,
    publishDate: '2027-04-11',
    yearEra: 'Hayalet Gemi Mary Celeste (1872): Mürettebat Neden Sağlam Gemiyi Terk Etti?',
    title: 'Das Geisterschiff Mary Celeste (1872): Warum verließen alle fluchtartig das Schiff?'
  },
  {
    number: 24,
    publishDate: '2027-04-18',
    yearEra: 'Kaspar Hauser Vakası (1828): 16 Yıl Karanlık Hücrede Tutulan Genç ve 2024 DNA Şoku',
    title: 'Der Fall Kaspar Hauser: Das rätselhafteste Findelkind der deutschen Geschichte'
  },
  {
    number: 25,
    publishDate: '2027-04-25',
    yearEra: 'Hameln / Fareli Köyün Kavalcısı (1284): Kaybolan 130 Çocuğa Gerçekte Ne Oldu?',
    title: 'Der Rattenfänger von Hameln (1284): Was geschah wirklich mit den 130 Kindern?'
  }
];

let channels = [];
let activeChannelId = 'ch_retroshift';
let videos = [];
let multiVideos = [];
let multiChannelMeta = createDefaultMultiMeta();
let monthlyRates = { default: 43.0 };
let currentFilter = 'all';
let multiMissingChannelFilter = null; // e.g. 'FR' to show videos not yet uploaded to FR
let activePacket = 'active30'; // 'active30' | 'all' | '1-30' | '31-60' ...
let hideUploaded = false;
let searchQuery = '';
let sortMode = 'num_asc'; // 'num_asc', 'num_desc', 'date_asc'

function formatYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentYM() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getRateForMonth(ym) {
  if (ym && monthlyRates && Number(monthlyRates[ym]) > 0) {
    return Number(monthlyRates[ym]);
  }
  return (monthlyRates && Number(monthlyRates.default) > 0) ? Number(monthlyRates.default) : 43.0;
}

function getVideoAdMonth(v) {
  if (v.adMonth && /^\d{4}-\d{2}$/.test(v.adMonth)) return v.adMonth;
  if (v.publishDate && /^\d{4}-\d{2}/.test(v.publishDate)) return v.publishDate.slice(0, 7);
  return getCurrentYM();
}

function getMultiAdMonth(mv, code) {
  const entry = mv.ads && mv.ads[code];
  if (entry && entry.month && /^\d{4}-\d{2}$/.test(entry.month)) return entry.month;
  if (mv.publishDate && /^\d{4}-\d{2}/.test(mv.publishDate)) return mv.publishDate.slice(0, 7);
  return getCurrentYM();
}

function formatTL(val) {
  const n = Number(val) || 0;
  const hasFrac = Math.abs(n - Math.round(n)) > 0.004;
  return n.toLocaleString('tr-TR', {
    minimumFractionDigits: hasFrac ? 2 : 0,
    maximumFractionDigits: 2
  }) + ' ₺';
}

function formatUSD(val) {
  const n = Number(val) || 0;
  return '$' + n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || 'Diğer';
  const [y, m] = ym.split('-').map(Number);
  const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  return `${months[m - 1] || m} ${y} (${ym})`;
}

function setCloudBadge(text, stateClass) {
  const badge = document.getElementById('cloudStatusBadge');
  if (!badge) return;
  badge.textContent = text;
  badge.className = 'cloud-badge ' + (stateClass || '');
}

function getActiveChannelObj() {
  return channels.find(c => c.id === activeChannelId) || channels[0] || { id: 'ch_retroshift', name: 'Retro Shift', defaultTime: '03:00' };
}

function getChannelName(channelId) {
  const ch = channels.find(c => c.id === channelId);
  return ch ? ch.name : 'Retro Shift';
}

// Mevcut kullanıcı verilerini korur, Retro Shift 31-65 ve akte_vergange 7-20 eksikse ekler
function ensureVideoFieldsAndBatches() {
  const retroChannel = channels.find(c => c.id === 'ch_retroshift' || (c.name.toLowerCase().includes('retro') && !c.name.toLowerCase().includes('short'))) || channels[0] || { id: 'ch_retroshift' };
  const retroChannelId = retroChannel.id;

  let akteChannel = channels.find(c => c.name.toLowerCase().includes('akte') || c.name.toLowerCase().includes('vergang'));
  if (!akteChannel) {
    akteChannel = channels.find(c => c.id !== retroChannelId);
  }
  if (!akteChannel) {
    akteChannel = { id: 'ch_kanal2', name: 'akte_vergange', defaultTime: '19:00' };
    channels.push(akteChannel);
  }
  const akteChannelId = akteChannel.id;

  let addedNewBatch = false;

  videos.forEach(v => {
    if (!v.channelId) v.channelId = retroChannelId;
    if (typeof v.images !== 'boolean') v.images = !!v.script;
    if (typeof v.adEnabled !== 'boolean') v.adEnabled = Number(v.adSpendTL) > 0;
    if (typeof v.adSpendTL !== 'number' || isNaN(v.adSpendTL)) v.adSpendTL = Number(v.adSpendTL) || 0;
    if (typeof v.adMonth !== 'string') v.adMonth = '';
  });

  // Retro Shift 31-65 kontrolü
  VIDEOS_31_TO_65.forEach(item => {
    const existing = videos.find(v => v.channelId === retroChannelId && Number(v.number) === item.number);
    if (!existing) {
      videos.push({
        id: 'v_retro_' + item.number,
        channelId: retroChannelId,
        number: item.number,
        yearEra: item.yearEra,
        title: item.title,
        script: true,
        images: true,
        elevenlabs: false,
        music: false,
        capcut: false,
        youtubeUpload: false,
        publishDate: item.publishDate,
        publishTime: '03:00',
        publishStatus: 'draft',
        notes: ''
      });
      addedNewBatch = true;
    }
  });

  // Retro Shift 66-75 kontrolü (22.12.2026 - 31.12.2026, Saat 03:00, Senaryo + Görseller + ElevenLabs Tamam)
  VIDEOS_66_TO_75.forEach(item => {
    const existing = videos.find(v => v.channelId === retroChannelId && Number(v.number) === item.number);
    if (!existing) {
      videos.push({
        id: 'v_retro_' + item.number,
        channelId: retroChannelId,
        number: item.number,
        yearEra: item.yearEra,
        title: item.title,
        script: true,
        images: true,
        elevenlabs: true,
        music: !!item.music,
        capcut: false,
        youtubeUpload: false,
        publishDate: item.publishDate,
        publishTime: '03:00',
        publishStatus: 'draft',
        notes: ''
      });
      addedNewBatch = true;
    }
  });

  // akte_vergange 7-20 kontrolü (Her Pazar 19:00, Kısa dönem kısmında Türkçe konu başlığı)
  AKTE_VIDEOS_7_TO_20.forEach(item => {
    const existing = videos.find(v => v.channelId === akteChannelId && Number(v.number) === item.number);
    if (!existing) {
      videos.push({
        id: 'v_akte_' + item.number,
        channelId: akteChannelId,
        number: item.number,
        yearEra: item.yearEra,
        title: item.title,
        script: true,
        images: false,
        elevenlabs: false,
        music: false,
        capcut: false,
        youtubeUpload: false,
        publishDate: item.publishDate,
        publishTime: '19:00',
        publishStatus: 'draft',
        notes: ''
      });
      addedNewBatch = true;
    }
  });

  return addedNewBatch;
}

function loadState() {
  const savedChannels = localStorage.getItem(CHANNELS_STORAGE_KEY);
  if (savedChannels) {
    try {
      channels = JSON.parse(savedChannels);
    } catch (e) {}
  }
  if (!Array.isArray(channels) || channels.length === 0) {
    channels = [...DEFAULT_CHANNELS];
    localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
  }

  const savedActive = localStorage.getItem(ACTIVE_CHANNEL_KEY);
  if (savedActive && (savedActive === 'all' || savedActive === 'multi_youtube' || channels.some(c => c.id === savedActive))) {
    activeChannelId = savedActive;
  } else {
    activeChannelId = channels[0].id;
  }

  const savedMulti = localStorage.getItem(MULTI_VIDEOS_STORAGE_KEY);
  if (savedMulti) {
    try {
      multiVideos = JSON.parse(savedMulti);
    } catch (e) {}
  }
  if (!Array.isArray(multiVideos) || multiVideos.length === 0) {
    multiVideos = JSON.parse(JSON.stringify(DEFAULT_MULTI_VIDEOS));
  }
  const savedMeta = localStorage.getItem(MULTI_META_STORAGE_KEY);
  if (savedMeta) {
    try {
      multiChannelMeta = JSON.parse(savedMeta);
    } catch (e) {}
  }
  const savedRates = localStorage.getItem(MONTHLY_RATES_STORAGE_KEY);
  if (savedRates) {
    try {
      const parsedRates = JSON.parse(savedRates);
      if (parsedRates && typeof parsedRates === 'object') monthlyRates = parsedRates;
    } catch (e) {}
  }
  if (!monthlyRates || typeof monthlyRates !== 'object' || !(Number(monthlyRates.default) > 0)) {
    monthlyRates = { default: 43.0, ...(monthlyRates || {}) };
  }
  ensureMultiVideoFields();
  localStorage.setItem(MULTI_VIDEOS_STORAGE_KEY, JSON.stringify(multiVideos));
  localStorage.setItem(MULTI_META_STORAGE_KEY, JSON.stringify(multiChannelMeta));
  localStorage.setItem(MONTHLY_RATES_STORAGE_KEY, JSON.stringify(monthlyRates));

  const savedVideos = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('retroshift_youtube_tracker_1perday_v1');
  if (savedVideos) {
    try {
      videos = JSON.parse(savedVideos);
    } catch (e) {}
  }

  if (!videos || videos.length === 0) {
    const base = new Date();
    videos = INITIAL_VIDEOS_1_TO_30.map((v, i) => {
      const d = new Date(base);
      d.setDate(d.getDate() + i);
      return {
        id: 'v_' + v.number,
        channelId: 'ch_retroshift',
        number: v.number,
        yearEra: v.yearEra,
        title: v.title,
        script: v.script,
        images: v.images,
        elevenlabs: v.elevenlabs,
        music: v.music,
        capcut: v.capcut,
        youtubeUpload: v.youtubeUpload,
        publishDate: formatYMD(d),
        publishTime: '03:00',
        publishStatus: v.publishStatus,
        notes: ''
      };
    });
  }

  ensureVideoFieldsAndBatches();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(videos));
  sortMode = isShortsChannel(activeChannelId) ? 'date_asc' : 'num_asc';
  updateSortLabel();
  syncDefaultTimeInput();
}

function ensureMultiVideoFields() {
  if (!multiChannelMeta || typeof multiChannelMeta !== 'object') {
    multiChannelMeta = createDefaultMultiMeta();
  }
  MULTI_CHANNELS.forEach(c => {
    if (!multiChannelMeta[c.code] || typeof multiChannelMeta[c.code] !== 'object') {
      multiChannelMeta[c.code] = { phoneVerified: false, phoneNumber: '', emailNote: '', notes: '' };
    }
    if (typeof multiChannelMeta[c.code].phoneVerified !== 'boolean') {
      multiChannelMeta[c.code].phoneVerified = false;
    }
    if (typeof multiChannelMeta[c.code].phoneNumber !== 'string') {
      multiChannelMeta[c.code].phoneNumber = '';
    }
    if (typeof multiChannelMeta[c.code].emailNote !== 'string') {
      multiChannelMeta[c.code].emailNote = '';
    }
    if (typeof multiChannelMeta[c.code].notes !== 'string') {
      multiChannelMeta[c.code].notes = '';
    }
  });

  multiVideos.forEach(mv => {
    if (!mv.uploads || typeof mv.uploads !== 'object') {
      mv.uploads = createEmptyMultiFlags();
    } else {
      MULTI_CHANNELS.forEach(c => {
        if (typeof mv.uploads[c.code] !== 'boolean') mv.uploads[c.code] = false;
      });
    }
    if (!mv.edits || typeof mv.edits !== 'object') {
      mv.edits = createEmptyMultiFlags();
      // Eğer daha önce yüklendi işaretlendiyse editi de yapılmış say
      MULTI_CHANNELS.forEach(c => {
        if (mv.uploads[c.code]) mv.edits[c.code] = true;
      });
    } else {
      MULTI_CHANNELS.forEach(c => {
        if (typeof mv.edits[c.code] !== 'boolean') mv.edits[c.code] = false;
      });
    }
    if (!mv.ads || typeof mv.ads !== 'object') {
      mv.ads = createEmptyMultiAds();
    } else {
      MULTI_CHANNELS.forEach(c => {
        const entry = mv.ads[c.code];
        if (!entry || typeof entry !== 'object') {
          mv.ads[c.code] = { enabled: false, amountTL: 0, month: '' };
        } else {
          entry.amountTL = Number(entry.amountTL) || 0;
          entry.enabled = typeof entry.enabled === 'boolean' ? entry.enabled : entry.amountTL > 0;
          entry.month = typeof entry.month === 'string' ? entry.month : '';
        }
      });
    }
  });
}

function getMultiAdCount(mv) {
  let count = 0;
  MULTI_CHANNELS.forEach(c => {
    if (mv.ads && mv.ads[c.code] && mv.ads[c.code].enabled) count++;
  });
  return count;
}

function getMultiVideoAdTotals(mv) {
  let tl = 0;
  let usd = 0;
  MULTI_CHANNELS.forEach(c => {
    const entry = mv.ads && mv.ads[c.code];
    if (entry && entry.enabled && Number(entry.amountTL) > 0) {
      const amt = Number(entry.amountTL);
      const ym = getMultiAdMonth(mv, c.code);
      tl += amt;
      usd += amt / getRateForMonth(ym);
    }
  });
  return { tl, usd };
}

function getMultiDoneCount(mv) {
  let count = 0;
  MULTI_CHANNELS.forEach(c => {
    if (mv.uploads && mv.uploads[c.code]) count++;
  });
  return count;
}

function getMultiEditCount(mv) {
  let count = 0;
  MULTI_CHANNELS.forEach(c => {
    if (mv.edits && mv.edits[c.code]) count++;
  });
  return count;
}

function isMultiRowDone(mv) {
  return getMultiDoneCount(mv) === MULTI_CHANNELS.length;
}

function syncDefaultTimeInput() {
  const timeInput = document.getElementById('defaultTimeInput');
  const timeBox = document.querySelector('.default-time-box');
  const autoBtn = document.getElementById('autoScheduleBtn');
  const isMulti = activeChannelId === 'multi_youtube';
  if (timeBox) timeBox.style.display = isMulti ? 'none' : 'inline-flex';
  if (autoBtn) autoBtn.style.display = isMulti ? 'none' : 'inline-flex';
  if (!timeInput || isMulti) return;
  const ch = getActiveChannelObj();
  timeInput.value = ch.defaultTime || '03:00';
}

async function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(videos));
  localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
  localStorage.setItem(MULTI_VIDEOS_STORAGE_KEY, JSON.stringify(multiVideos));
  localStorage.setItem(MULTI_META_STORAGE_KEY, JSON.stringify(multiChannelMeta));
  localStorage.setItem(MONTHLY_RATES_STORAGE_KEY, JSON.stringify(monthlyRates));
  localStorage.setItem(ACTIVE_CHANNEL_KEY, activeChannelId);

  if (isFirebaseInitialized && db) {
    try {
      setCloudBadge('☁️ Kaydediliyor...', 'saving');
      const docRef = doc(db, 'sync_data', FIRESTORE_DOC_ID);
      await setDoc(docRef, {
        channels,
        videos,
        multiVideos,
        multiChannelMeta,
        monthlyRates,
        updatedAt: new Date().toISOString()
      });
      setCloudBadge('☁️ Bulut Aktif 🟢', 'online');
    } catch (err) {
      console.error('Firestore kayıt hatası:', err);
      setCloudBadge('⚠️ Yerel Kayıt (Bulut Hatası)', '');
    }
  }
}

function initFirebaseRealtimeSync() {
  if (!isFirebaseInitialized || !db) {
    setCloudBadge('💾 Sadece Yerel Hafıza', '');
    return;
  }

  const docRef = doc(db, 'sync_data', FIRESTORE_DOC_ID);
  onSnapshot(
    docRef,
    snap => {
      if (snap.exists()) {
        const data = snap.data();
        let changed = false;

        if (data && Array.isArray(data.channels) && data.channels.length > 0) {
          if (JSON.stringify(data.channels) !== JSON.stringify(channels)) {
            channels = data.channels;
            localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(channels));
            changed = true;
          }
        }

        if (data && Array.isArray(data.videos) && data.videos.length > 0) {
          videos = data.videos;
          const addedBatch = ensureVideoFieldsAndBatches();
          localStorage.setItem(STORAGE_KEY, JSON.stringify(videos));
          changed = true;
          if (addedBatch) {
            saveState();
          }
        }

        if (data && Array.isArray(data.multiVideos) && data.multiVideos.length > 0) {
          if (JSON.stringify(data.multiVideos) !== JSON.stringify(multiVideos)) {
            multiVideos = data.multiVideos;
            changed = true;
          }
        }

        if (data && data.multiChannelMeta && typeof data.multiChannelMeta === 'object') {
          if (JSON.stringify(data.multiChannelMeta) !== JSON.stringify(multiChannelMeta)) {
            multiChannelMeta = data.multiChannelMeta;
            changed = true;
          }
        }

        if (data && data.monthlyRates && typeof data.monthlyRates === 'object') {
          if (JSON.stringify(data.monthlyRates) !== JSON.stringify(monthlyRates)) {
            monthlyRates = data.monthlyRates;
            if (!(Number(monthlyRates.default) > 0)) monthlyRates.default = 43.0;
            changed = true;
          }
        }

        ensureMultiVideoFields();
        localStorage.setItem(MULTI_VIDEOS_STORAGE_KEY, JSON.stringify(multiVideos));
        localStorage.setItem(MULTI_META_STORAGE_KEY, JSON.stringify(multiChannelMeta));
        localStorage.setItem(MONTHLY_RATES_STORAGE_KEY, JSON.stringify(monthlyRates));

        if (data && (!Array.isArray(data.multiVideos) || !data.multiChannelMeta || !data.monthlyRates)) {
          saveState();
        }

        if (changed) {
          if (activeChannelId !== 'all' && activeChannelId !== 'multi_youtube' && !channels.some(c => c.id === activeChannelId)) {
            activeChannelId = channels[0].id;
          }
          syncDefaultTimeInput();
          renderAll();
        }
        setCloudBadge('☁️ Bulut Aktif 🟢', 'online');
      } else {
        saveState();
      }
    },
    err => {
      console.error('Firestore dinleme hatası:', err);
      setCloudBadge('💾 Yerel Hafıza Aktif', '');
    }
  );
}

function getChannelVideos() {
  if (activeChannelId === 'all') return videos;
  return videos.filter(v => v.channelId === activeChannelId);
}

function isShortsChannel(channelId) {
  if (!channelId || channelId === 'all') return false;
  const ch = channels.find(c => c.id === channelId);
  return !!(ch && ch.name.toLowerCase().includes('short'));
}

function isRowDone(v) {
  if (isShortsChannel(v.channelId)) {
    return !!(v.capcut && v.youtubeUpload);
  }
  return !!(v.script && v.images && v.elevenlabs && v.music && v.capcut && v.youtubeUpload);
}

function updateSortLabel() {
  const lbl = document.getElementById('sortDirLabel');
  if (!lbl) return;
  if (sortMode === 'date_asc') lbl.textContent = 'Yayın Tarihi';
  else if (sortMode === 'num_desc') lbl.textContent = 'Son → 1';
  else lbl.textContent = '1 → Son';
}

function getSortedVideos(list) {
  return [...list].sort((a, b) => {
    if (sortMode === 'date_asc') {
      const da = a.publishDate || '9999-99-99';
      const db = b.publishDate || '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      return b.number - a.number;
    }
    if (sortMode === 'num_desc') return b.number - a.number;
    return a.number - b.number;
  });
}

function renderChannelBar() {
  const container = document.getElementById('channelTabs');
  const editBtn = document.getElementById('editChannelBtn');

  const tabsHtml = channels.map(ch => {
    const count = videos.filter(v => v.channelId === ch.id).length;
    const isActive = activeChannelId === ch.id;
    return `
      <button type="button" class="channel-tab ${isActive ? 'active' : ''}" onclick="selectChannel('${ch.id}')">
        <span>📺 ${escapeHtml(ch.name)}</span>
        <span class="channel-count">${count}</span>
      </button>
    `;
  }).join('');

  const multiTabHtml = `
    <button type="button" class="channel-tab multi-tab ${activeChannelId === 'multi_youtube' ? 'active' : ''}" onclick="selectChannel('multi_youtube')">
      <span>🌍 Multi YouTube (10 Kanal)</span>
      <span class="channel-count">${multiVideos.length}</span>
    </button>
  `;

  const allTabHtml = `
    <button type="button" class="channel-tab ${activeChannelId === 'all' ? 'active' : ''}" onclick="selectChannel('all')">
      <span>🌐 Tüm Kanallar</span>
      <span class="channel-count">${videos.length}</span>
    </button>
  `;

  container.innerHTML = tabsHtml + multiTabHtml + allTabHtml;
  if (editBtn) {
    editBtn.style.display = (activeChannelId === 'all' || activeChannelId === 'multi_youtube') ? 'none' : 'inline-flex';
  }
}

window.selectChannel = function(channelId) {
  activeChannelId = channelId;
  localStorage.setItem(ACTIVE_CHANNEL_KEY, activeChannelId);
  currentFilter = 'all';
  multiMissingChannelFilter = null;
  activePacket = 'active30';
  sortMode = isShortsChannel(activeChannelId) ? 'date_asc' : 'num_asc';
  updateSortLabel();
  syncDefaultTimeInput();
  renderAll();
};

window.selectPacket = function(packKey) {
  activePacket = packKey;
  renderPacketBar();
  renderTable();
  const wrapper = document.getElementById('tableWrapper');
  if (wrapper) wrapper.scrollTop = 0;
};

window.toggleHideUploaded = function(checked) {
  hideUploaded = !!checked;
  renderPacketBar();
  renderTable();
};

window.toggleMultiChannelFilter = function(code) {
  if (multiMissingChannelFilter === code) {
    multiMissingChannelFilter = null;
  } else {
    multiMissingChannelFilter = code;
  }
  renderFilterPills();
  renderTable();
};

window.togglePhoneVerified = function(code, ev) {
  if (ev) ev.stopPropagation();
  if (!multiChannelMeta[code]) {
    multiChannelMeta[code] = { phoneVerified: false, phoneNumber: '', emailNote: '', notes: '' };
  }
  multiChannelMeta[code].phoneVerified = !multiChannelMeta[code].phoneVerified;
  renderAll();
  saveState();
};

window.openMultiChannelInfoModal = function(code, ev) {
  if (ev) ev.stopPropagation();
  const ch = MULTI_CHANNELS.find(c => c.code === code);
  if (!ch) return;
  if (!multiChannelMeta[code]) {
    multiChannelMeta[code] = { phoneVerified: false, phoneNumber: '', emailNote: '', notes: '' };
  }
  const meta = multiChannelMeta[code];
  document.getElementById('multiChInfoTitle').textContent = `${ch.flag} ${ch.code} — Kanal Doğrulama & Not`;
  document.getElementById('multiChInfoCode').value = code;
  document.getElementById('multiChInfoMeta').innerHTML = `
    <strong>${escapeHtml(ch.name)}</strong>
    <span>Handle: ${escapeHtml(ch.handle)} • En iyi yükleme: ${escapeHtml(ch.window)}</span>
  `;
  document.getElementById('multiChPhoneVerified').checked = !!meta.phoneVerified;
  document.getElementById('multiChPhoneNumber').value = meta.phoneNumber || '';
  document.getElementById('multiChEmailNote').value = meta.emailNote || '';
  document.getElementById('multiChNotes').value = meta.notes || '';
  document.getElementById('multiChannelInfoModal').classList.remove('hidden');
};

function closeMultiChannelInfoModal() {
  document.getElementById('multiChannelInfoModal').classList.add('hidden');
}

function renderFilterPills() {
  const container = document.getElementById('filterPills');
  if (!container) return;

  if (activeChannelId === 'multi_youtube') {
    const pills = [
      { key: 'all', label: 'Tümü' },
      { key: 'incomplete', label: '⏳ Yükleme Bekleyen' },
      { key: 'missing_edits', label: '✂️ CapCut Edit Bekleyen' },
      { key: 'missing_ads', label: '📢 Reklam Verilmeyen' },
      { key: 'has_ads', label: '💰 Reklam Verilen' },
      { key: 'done', label: '✅ 10/10 Yüklenen' }
    ];
    let html = pills.map(p => `
      <button class="pill ${currentFilter === p.key && !multiMissingChannelFilter ? 'active' : ''}" data-filter="${p.key}">${p.label}</button>
    `).join('');

    if (multiMissingChannelFilter) {
      const chInfo = MULTI_CHANNELS.find(c => c.code === multiMissingChannelFilter);
      html += `
        <button class="pill active" id="clearMultiChFilterBtn">
          ${chInfo ? chInfo.flag + ' ' + chInfo.code : multiMissingChannelFilter} Yüklenmeyenler ✕
        </button>
      `;
    } else {
      html += `<span style="font-size:0.72rem; color:#64748b; padding:4px 6px;">💡 📱 Doğrulama • ✂️ Edit • 📤 Yükleme • 📢 Reklam</span>`;
    }

    container.innerHTML = html;
    container.querySelectorAll('.pill[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        currentFilter = btn.getAttribute('data-filter');
        multiMissingChannelFilter = null;
        renderFilterPills();
        renderTable();
      });
    });
    const clearBtn = document.getElementById('clearMultiChFilterBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        multiMissingChannelFilter = null;
        renderFilterPills();
        renderTable();
      });
    }
    return;
  }

  const isShorts = isShortsChannel(activeChannelId);

  const pills = isShorts
    ? [
        { key: 'all', label: 'Tümü' },
        { key: 'incomplete', label: '⏳ Sadece Eksikler' },
        { key: 'missing_capcut', label: '🎬 Video Hazır Olmayan' },
        { key: 'missing_upload', label: '📤 Yükleme Bekleyen' },
        { key: 'missing_ad', label: '📢 Reklamsızlar' },
        { key: 'has_ad', label: '💰 Reklam Verilenler' },
        { key: 'done', label: '✅ Tamamlananlar' }
      ]
    : [
        { key: 'all', label: 'Tümü' },
        { key: 'incomplete', label: '⏳ Sadece Eksikleri Olanlar' },
        { key: 'missing_images', label: '🖼️ Görsel Bekleyen' },
        { key: 'missing_elevenlabs', label: '🎙️ ElevenLabs Bekleyen' },
        { key: 'missing_music', label: '🎵 Müzik Bekleyen' },
        { key: 'missing_capcut', label: '✂️ CapCut Bekleyen' },
        { key: 'missing_upload', label: '📤 Yükleme Bekleyen' },
        { key: 'missing_ad', label: '📢 Reklamsızlar' },
        { key: 'has_ad', label: '💰 Reklam Verilenler' },
        { key: 'done', label: '✅ Tamamlananlar' }
      ];

  container.innerHTML = pills.map(p => `
    <button class="pill ${currentFilter === p.key ? 'active' : ''}" data-filter="${p.key}">${p.label}</button>
  `).join('');

  container.querySelectorAll('.pill').forEach(btn => {
    btn.addEventListener('click', () => {
      currentFilter = btn.getAttribute('data-filter');
      if ((currentFilter === 'done' || currentFilter === 'has_ad') && activePacket === 'active30') {
        activePacket = 'all';
      }
      renderFilterPills();
      renderPacketBar();
      renderTable();
    });
  });
}

function renderSummary() {
  if (activeChannelId === 'multi_youtube') {
    const totalVids = multiVideos.length;
    const verifiedCount = MULTI_CHANNELS.filter(c => multiChannelMeta[c.code] && multiChannelMeta[c.code].phoneVerified).length;
    const totalSlots = totalVids * MULTI_CHANNELS.length;
    const editSlots = multiVideos.reduce((acc, mv) => acc + getMultiEditCount(mv), 0);
    const uploadedSlots = multiVideos.reduce((acc, mv) => acc + getMultiDoneCount(mv), 0);

    document.getElementById('summaryBar').innerHTML = `
      <div class="sum-box">
        <span class="sum-label">🌍 Toplam Video</span>
        <span class="sum-val">${totalVids}</span>
      </div>
      <div class="sum-box">
        <span class="sum-label">📱 Telefon Doğrulanmış</span>
        <span class="sum-val" style="color:${verifiedCount === MULTI_CHANNELS.length ? '#34d399' : '#fbbf24'}">${verifiedCount} / ${MULTI_CHANNELS.length}</span>
      </div>
      <div class="sum-box">
        <span class="sum-label">✂️ CapCut Edit Biten</span>
        <span class="sum-val" style="color:#fcd34d">${editSlots} / ${totalSlots}</span>
      </div>
      <div class="sum-box">
        <span class="sum-label">📤 YouTube Yüklenen</span>
        <span class="sum-val" style="color:#34d399">${uploadedSlots} / ${totalSlots}</span>
      </div>
    `;
    return;
  }

  const list = getChannelVideos();
  const total = list.length;
  const isShorts = isShortsChannel(activeChannelId);

  if (isShorts) {
    const readyCount = list.filter(v => v.capcut).length;
    const uploaded = list.filter(v => v.youtubeUpload).length;
    const remaining = total - uploaded;
    document.getElementById('summaryBar').innerHTML = `
      <div class="sum-box">
        <span class="sum-label">📱 Toplam Short</span>
        <span class="sum-val">${total}</span>
      </div>
      <div class="sum-box">
        <span class="sum-label">🎬 Video Hazır</span>
        <span class="sum-val" style="color:${readyCount === total && total > 0 ? '#34d399' : '#fbbf24'}">${readyCount} / ${total}</span>
      </div>
      <div class="sum-box">
        <span class="sum-label">📤 YouTube Yüklendi</span>
        <span class="sum-val" style="color:#60a5fa">${uploaded} / ${total}</span>
      </div>
      <div class="sum-box">
        <span class="sum-label">⏳ Kalan Short</span>
        <span class="sum-val" style="color:#cbd5e1">${remaining}</span>
      </div>
    `;
    return;
  }

  const imagesDone = list.filter(v => v.images).length;
  const eleven = list.filter(v => v.elevenlabs).length;
  const music = list.filter(v => v.music).length;
  const capcut = list.filter(v => v.capcut).length;
  const uploaded = list.filter(v => v.youtubeUpload).length;

  document.getElementById('summaryBar').innerHTML = `
    <div class="sum-box">
      <span class="sum-label">🎬 Kanal Video Sayısı</span>
      <span class="sum-val">${total}</span>
    </div>
    <div class="sum-box">
      <span class="sum-label">🖼️ Görseller Hazır</span>
      <span class="sum-val" style="color:${imagesDone === total && total > 0 ? '#34d399' : '#fbbf24'}">${imagesDone} / ${total}</span>
    </div>
    <div class="sum-box">
      <span class="sum-label">🎙️ ElevenLabs Hazır</span>
      <span class="sum-val" style="color:${eleven === total && total > 0 ? '#34d399' : '#fbbf24'}">${eleven} / ${total}</span>
    </div>
    <div class="sum-box">
      <span class="sum-label">🎵 Müzik İndirilen</span>
      <span class="sum-val" style="color:${music === total && total > 0 ? '#34d399' : '#fbbf24'}">${music} / ${total}</span>
    </div>
    <div class="sum-box">
      <span class="sum-label">✂️ CapCut Biten</span>
      <span class="sum-val" style="color:${capcut === total && total > 0 ? '#34d399' : '#fbbf24'}">${capcut} / ${total}</span>
    </div>
    <div class="sum-box">
      <span class="sum-label">📤 YT Yüklenen</span>
      <span class="sum-val" style="color:#60a5fa">${uploaded} / ${total}</span>
    </div>
  `;
}

function renderTableHead(isShorts) {
  const thead = document.getElementById('tableHead');
  if (!thead) return;
  if (isShorts) {
    thead.innerHTML = `
      <tr>
        <th class="col-no" id="thSortNo" style="cursor:pointer;" title="Sıralamayı değiştirmek için tıklayın">No ⇅</th>
        <th class="col-title">Short Video Konusu / Başlık</th>
        <th class="col-check">🎬 Video<br><small>Hazır mı?</small></th>
        <th class="col-check">📤 YouTube<br><small>Yüklendi mi?</small></th>
        <th class="col-ad">📢 Reklam (TL)<br><small>Verildi / Tutar</small></th>
        <th class="col-date">📅 Yayın Günü & Saati<br><small>Her Gün 20:00</small></th>
        <th class="col-status">Durum</th>
        <th class="col-action"></th>
      </tr>
    `;
  } else {
    thead.innerHTML = `
      <tr>
        <th class="col-no" id="thSortNo" style="cursor:pointer;" title="Sıralamayı değiştirmek için tıklayın">No ⇅</th>
        <th class="col-title">Video Konusu / Başlık</th>
        <th class="col-check">📝 Senaryo<br><small>Metin Hazır mı?</small></th>
        <th class="col-check">🖼️ Görseller<br><small>Oluşturuldu mu?</small></th>
        <th class="col-check">🎙️ ElevenLabs<br><small>Ses Hazır mı?</small></th>
        <th class="col-check">🎵 YT Müzik<br><small>İndirildi mi?</small></th>
        <th class="col-check">✂️ CapCut<br><small>Bitti mi?</small></th>
        <th class="col-check">📤 YouTube<br><small>Yüklendi mi?</small></th>
        <th class="col-ad">📢 Reklam (TL)<br><small>Verildi / Tutar</small></th>
        <th class="col-date">📅 Yayın Günü & Saati<br><small>Planlanan Tarih</small></th>
        <th class="col-status">Durum</th>
        <th class="col-action"></th>
      </tr>
    `;
  }
  const thSortNo = document.getElementById('thSortNo');
  if (thSortNo) thSortNo.addEventListener('click', window.cycleSortMode);
}

function renderPacketBar() {
  const bar = document.getElementById('packetBar');
  if (!bar) return;

  if (activeChannelId === 'multi_youtube') {
    bar.classList.add('hidden');
    return;
  }

  const baseList = getChannelVideos();
  if (baseList.length <= 30) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');
  const maxNum = Math.max(...baseList.map(v => Number(v.number) || 0), 30);
  const packetSize = 30;
  const packButtons = [];

  packButtons.push(`
    <button type="button" class="pack-btn pack-active-smart ${activePacket === 'active30' ? 'active' : ''}" onclick="selectPacket('active30')" title="Yüklenmiş olanları gizler ve sıradaki ilk 30 videoyu gösterir">
      🎯 Aktif (Sıradaki 30)
    </button>
  `);

  for (let start = 1; start <= maxNum; start += packetSize) {
    const end = Math.min(start + packetSize - 1, maxNum);
    const key = `${start}-${end}`;
    const inPack = baseList.filter(v => Number(v.number) >= start && Number(v.number) <= end);
    if (inPack.length === 0) continue;
    const allUploaded = inPack.every(v => v.youtubeUpload || v.publishStatus === 'published');
    packButtons.push(`
      <button type="button" class="pack-btn ${allUploaded ? 'pack-done' : ''} ${activePacket === key ? 'active' : ''}" onclick="selectPacket('${key}')">
        ${start}–${end}${allUploaded ? ' ✓' : ''}
      </button>
    `);
  }

  packButtons.push(`
    <button type="button" class="pack-btn ${activePacket === 'all' ? 'active' : ''}" onclick="selectPacket('all')">
      Tümü (${baseList.length})
    </button>
  `);

  bar.innerHTML = `
    <div class="packet-pills">${packButtons.join('')}</div>
    <div class="packet-right">
      <label class="hide-uploaded-toggle" title="YouTube'a yüklenmiş videoları bu görünümde gizle">
        <input type="checkbox" ${hideUploaded || activePacket === 'active30' ? 'checked' : ''} ${activePacket === 'active30' ? 'disabled' : ''} onchange="toggleHideUploaded(this.checked)" />
        <span>🙈 Yüklenenleri Gizle</span>
      </label>
      <span id="packetShownCount"></span>
    </div>
  `;
}

function renderMultiYoutubeTable() {
  const thead = document.getElementById('tableHead');
  const tbody = document.getElementById('tableBody');

  if (thead) {
    const chHeaders = MULTI_CHANNELS.map(ch => {
      const uploadedInCh = multiVideos.filter(mv => mv.uploads && mv.uploads[ch.code]).length;
      const isFiltered = multiMissingChannelFilter === ch.code;
      const meta = multiChannelMeta[ch.code] || {};
      const isPhoneOk = !!meta.phoneVerified;
      const hasNote = !!(
        (meta.phoneNumber && meta.phoneNumber.trim()) ||
        (meta.emailNote && meta.emailNote.trim()) ||
        (meta.notes && meta.notes.trim())
      );
      const phoneTip = isPhoneOk
        ? `${ch.name}: Telefon doğrulaması TAMAM ✅ (Kaldırmak için tıkla)`
        : `${ch.name}: Telefon doğrulaması YAPILMADI ❌ (Onaylamak için tıkla)`;
      const editTip = hasNote
        ? `${ch.name}: Kayıtlı doğrulama numarası / notu görüntüle veya düzenle`
        : `${ch.name}: Doğrulama numarası / not ekle`;
      const tip = `${ch.name} (${ch.handle}) • En iyi saat: ${ch.window} • Yüklenen: ${uploadedInCh}/${multiVideos.length} (Eksikleri süzmek için tıkla)`;
      return `
        <th class="multi-col-th ${isFiltered ? 'filter-col-active' : ''}" onclick="toggleMultiChannelFilter('${ch.code}')" title="${escapeHtml(tip)}">
          <div class="phone-ctrl-row">
            <button type="button" class="phone-verify-btn ${isPhoneOk ? 'verified' : ''}" onclick="togglePhoneVerified('${ch.code}', event)" title="${escapeHtml(phoneTip)}">
              📱${isPhoneOk ? '✓' : ''}
            </button>
            <button type="button" class="phone-edit-btn ${hasNote ? 'has-note' : ''}" onclick="openMultiChannelInfoModal('${ch.code}', event)" title="${escapeHtml(editTip)}">
              ✏️
            </button>
          </div>
          <span class="multi-col-code">${ch.flag} ${ch.code}</span>
          <span class="multi-col-time">${ch.tsi}</span>
        </th>
      `;
    }).join('');

    thead.innerHTML = `
      <tr>
        <th class="col-no" id="thSortNo" style="cursor:pointer;" title="Sıralamayı değiştirmek için tıklayın">No ⇅</th>
        <th class="col-title">Video Konusu / Başlık</th>
        <th class="col-multi-date">📅 Yayın Tarihi</th>
        <th class="col-multi-prog" title="CapCut Edit / YouTube Yükleme / Reklam Harcaması">✂️ / 📤 / 📢</th>
        ${chHeaders}
        <th class="col-action"></th>
      </tr>
    `;
    const thSortNo = document.getElementById('thSortNo');
    if (thSortNo) thSortNo.addEventListener('click', window.cycleSortMode);
  }

  const filtered = getSortedVideos(
    multiVideos.filter(mv => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!`${mv.number} ${mv.title} ${mv.subtitle || ''} ${mv.notes || ''}`.toLowerCase().includes(q)) return false;
      }
      if (multiMissingChannelFilter) {
        return !(mv.uploads && mv.uploads[multiMissingChannelFilter]);
      }
      if (currentFilter === 'incomplete') return !isMultiRowDone(mv);
      if (currentFilter === 'missing_edits') return getMultiEditCount(mv) < MULTI_CHANNELS.length;
      if (currentFilter === 'missing_ads') return getMultiAdCount(mv) < MULTI_CHANNELS.length;
      if (currentFilter === 'has_ads') return getMultiAdCount(mv) > 0;
      if (currentFilter === 'done') return isMultiRowDone(mv);
      return true;
    })
  );

  const colSpan = 5 + MULTI_CHANNELS.length;
  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${colSpan}" style="text-align:center; padding:32px; color:#94a3b8;">
          Bu filtrede Multi YouTube videosu yok. Yeni video eklemek için sağ üstteki <strong>"+ Yeni Video"</strong> butonunu kullanabilirsiniz.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(mv => {
    const editCount = getMultiEditCount(mv);
    const doneCount = getMultiDoneCount(mv);
    const adCount = getMultiAdCount(mv);
    const adTotals = getMultiVideoAdTotals(mv);
    const allEditsDone = editCount === MULTI_CHANNELS.length;
    const allDone = doneCount === MULTI_CHANNELS.length;
    const editProgClass = allEditsDone ? 'edit-complete' : (editCount > 0 ? 'partial' : '');
    const uploadProgClass = allDone ? 'complete' : (doneCount > 0 ? 'partial' : '');

    const channelCells = MULTI_CHANNELS.map(ch => {
      const isEdited = !!(mv.edits && mv.edits[ch.code]);
      const isUploaded = !!(mv.uploads && mv.uploads[ch.code]);
      const adObj = (mv.ads && mv.ads[ch.code]) || { enabled: false, amountTL: 0, month: '' };
      const isAdOn = !!adObj.enabled;
      const adAmt = Number(adObj.amountTL) || 0;
      const adLabel = isAdOn ? (adAmt > 0 ? `📢 ${Math.round(adAmt)}₺` : '📢✓') : '📢';
      const editTip = `${ch.flag} ${ch.name} — CapCut Edit: ${isEdited ? 'Yapıldı ✅' : 'Bekliyor'}`;
      const uploadTip = `${ch.flag} ${ch.name} (${ch.handle}) • ${ch.window} — YouTube Yükleme: ${isUploaded ? 'Yüklendi ✅' : 'Bekliyor'}`;
      const adTip = `${ch.flag} ${ch.name} — Reklam: ${isAdOn ? formatTL(adAmt) : 'Reklam Verilmedi'} (Düzenlemek için tıkla)`;
      return `
        <td class="multi-cell">
          <div class="multi-dual-stack">
            <button type="button" class="multi-mini-btn ${isEdited ? 'edit-done' : ''}" onclick="toggleMultiEdit('${mv.id}', '${ch.code}')" title="${escapeHtml(editTip)}">
              ✂️${isEdited ? '✓' : ''}
            </button>
            <button type="button" class="multi-mini-btn ${isUploaded ? 'upload-done' : ''}" onclick="toggleMultiUpload('${mv.id}', '${ch.code}')" title="${escapeHtml(uploadTip)}">
              📤${isUploaded ? '✓' : ''}
            </button>
            <button type="button" class="multi-mini-btn ${isAdOn ? 'ad-done' : ''}" onclick="openMultiAdModal('${mv.id}', '${ch.code}')" title="${escapeHtml(adTip)}">
              ${adLabel}
            </button>
          </div>
        </td>
      `;
    }).join('');

    return `
      <tr id="row_${mv.id}" class="${allDone ? 'row-done' : ''}">
        <td class="col-no">#${mv.number}</td>
        <td class="col-title">
          <div class="video-main-title">${escapeHtml(mv.title)}</div>
          <div class="video-sub-info">
            ${mv.subtitle ? `<span>🎬 ${escapeHtml(mv.subtitle)}</span>` : ''}
            ${mv.notes ? `<span class="note-inline">📌 ${escapeHtml(mv.notes)}</span>` : ''}
          </div>
        </td>
        <td class="col-multi-date">
          <input type="date" class="inline-input" value="${mv.publishDate || ''}" onchange="updateMultiDate('${mv.id}', this.value)" />
        </td>
        <td class="col-multi-prog">
          <div class="multi-prog-stack">
            <button type="button" class="multi-prog-btn ${editProgClass}" onclick="toggleAllMultiEdits('${mv.id}')" title="10 kanalın tamamında CapCut Edit durumunu toplu değiştir">
              ✂️ ${editCount}/${MULTI_CHANNELS.length}
            </button>
            <button type="button" class="multi-prog-btn ${uploadProgClass}" onclick="toggleAllMultiChannels('${mv.id}')" title="10 kanalın tamamında YouTube Yükleme durumunu toplu değiştir">
              📤 ${doneCount}/${MULTI_CHANNELS.length}
            </button>
            <button type="button" class="multi-prog-btn ${adCount > 0 ? 'ad-active' : ''}" onclick="openAdSummaryModal()" title="Bu videoda ${adCount}/10 kanala reklam verildi (${formatTL(adTotals.tl)} ≈ ${formatUSD(adTotals.usd)})">
              📢 ${adTotals.tl > 0 ? formatTL(adTotals.tl) : `${adCount}/${MULTI_CHANNELS.length}`}
            </button>
          </div>
        </td>
        ${channelCells}
        <td class="col-action">
          <button class="edit-icon-btn" onclick="openMultiModal('${mv.id}')" title="Düzenle / Sil">✏️</button>
        </td>
      </tr>
    `;
  }).join('');
}

window.toggleMultiEdit = function(id, code) {
  const mv = multiVideos.find(x => x.id === id);
  if (!mv) return;
  if (!mv.edits) mv.edits = createEmptyMultiFlags();
  mv.edits[code] = !mv.edits[code];
  renderAll();
  saveState();
};

window.toggleAllMultiEdits = function(id) {
  const mv = multiVideos.find(x => x.id === id);
  if (!mv) return;
  if (!mv.edits) mv.edits = createEmptyMultiFlags();
  const targetState = getMultiEditCount(mv) !== MULTI_CHANNELS.length;
  MULTI_CHANNELS.forEach(c => { mv.edits[c.code] = targetState; });
  renderAll();
  saveState();
};

window.toggleMultiUpload = function(id, code) {
  const mv = multiVideos.find(x => x.id === id);
  if (!mv) return;
  if (!mv.uploads) mv.uploads = createEmptyMultiFlags();
  if (!mv.edits) mv.edits = createEmptyMultiFlags();
  mv.uploads[code] = !mv.uploads[code];
  if (mv.uploads[code]) mv.edits[code] = true;
  renderAll();
  saveState();
};

window.toggleAllMultiChannels = function(id) {
  const mv = multiVideos.find(x => x.id === id);
  if (!mv) return;
  if (!mv.uploads) mv.uploads = createEmptyMultiFlags();
  if (!mv.edits) mv.edits = createEmptyMultiFlags();
  const targetState = !isMultiRowDone(mv);
  MULTI_CHANNELS.forEach(c => {
    mv.uploads[c.code] = targetState;
    if (targetState) mv.edits[c.code] = true;
  });
  renderAll();
  saveState();
};

window.updateMultiDate = function(id, val) {
  const mv = multiVideos.find(x => x.id === id);
  if (!mv) return;
  mv.publishDate = val;
  saveState();
};

window.openMultiModal = function(id) {
  const modal = document.getElementById('multiVideoModal');
  const delBtn = document.getElementById('deleteMultiVideoBtn');
  if (!id) {
    const nextNo = multiVideos.length ? Math.max(...multiVideos.map(x => Number(x.number) || 0)) + 1 : 1;
    document.getElementById('multiModalTitle').textContent = '🌍 Yeni Multi YouTube Videosu Ekle';
    document.getElementById('multiFormId').value = '';
    document.getElementById('multiFormNumber').value = nextNo;
    document.getElementById('multiFormDate').value = formatYMD(new Date());
    document.getElementById('multiFormTitle').value = '';
    document.getElementById('multiFormSubtitle').value = '';
    document.getElementById('multiFormNotes').value = '';
    delBtn.style.display = 'none';
  } else {
    const mv = multiVideos.find(x => x.id === id);
    if (!mv) return;
    document.getElementById('multiModalTitle').textContent = `🌍 Multi Video #${mv.number} Düzenle`;
    document.getElementById('multiFormId').value = mv.id;
    document.getElementById('multiFormNumber').value = mv.number;
    document.getElementById('multiFormDate').value = mv.publishDate || '';
    document.getElementById('multiFormTitle').value = mv.title || '';
    document.getElementById('multiFormSubtitle').value = mv.subtitle || '';
    document.getElementById('multiFormNotes').value = mv.notes || '';
    delBtn.style.display = 'inline-flex';
  }
  modal.classList.remove('hidden');
};

function closeMultiModal() {
  document.getElementById('multiVideoModal').classList.add('hidden');
}

function renderTable() {
  if (activeChannelId === 'multi_youtube') {
    renderMultiYoutubeTable();
    return;
  }

  const tbody = document.getElementById('tableBody');
  const isShorts = isShortsChannel(activeChannelId);
  renderTableHead(isShorts);
  const colSpan = isShorts ? 8 : 12;
  const baseList = getChannelVideos();
  const usePackets = baseList.length > 30 && !searchQuery;

  let filtered = getSortedVideos(
    baseList.filter(v => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!`${v.number} ${v.title} ${v.yearEra} ${v.notes} ${getChannelName(v.channelId)}`.toLowerCase().includes(q)) return false;
      }
      if (currentFilter === 'incomplete') return !isRowDone(v);
      if (currentFilter === 'missing_images') return !v.images;
      if (currentFilter === 'missing_elevenlabs') return !v.elevenlabs;
      if (currentFilter === 'missing_music') return !v.music;
      if (currentFilter === 'missing_capcut') return !v.capcut;
      if (currentFilter === 'missing_upload') return !v.youtubeUpload;
      if (currentFilter === 'missing_ad') return !v.adEnabled;
      if (currentFilter === 'has_ad') return !!v.adEnabled;
      if (currentFilter === 'done') return isRowDone(v);
      return true;
    })
  );

  // 30'lu paket ve Aktif Sıra (Sıradaki 30) uygulaması
  if (usePackets && currentFilter !== 'done' && currentFilter !== 'has_ad') {
    if (activePacket === 'active30') {
      filtered = filtered.filter(v => !(v.youtubeUpload || v.publishStatus === 'published')).slice(0, 30);
    } else if (activePacket !== 'all' && activePacket.includes('-')) {
      const [sStr, eStr] = activePacket.split('-');
      const sNum = Number(sStr);
      const eNum = Number(eStr);
      filtered = filtered.filter(v => Number(v.number) >= sNum && Number(v.number) <= eNum);
      if (hideUploaded) {
        filtered = filtered.filter(v => !(v.youtubeUpload || v.publishStatus === 'published'));
      }
    } else if (hideUploaded) {
      filtered = filtered.filter(v => !(v.youtubeUpload || v.publishStatus === 'published'));
    }
  }

  const countEl = document.getElementById('packetShownCount');
  if (countEl) {
    countEl.textContent = `Gösterilen: ${filtered.length} / ${baseList.length}`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="${colSpan}" style="text-align:center; padding:32px; color:#94a3b8;">
          Bu kanalda veya filtrede henüz video yok. Sağ üstteki <strong>"+ Yeni Video"</strong> butonundan ekleyebilirsiniz.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(v => {
    const done = isRowDone(v);
    const showChannelBadge = activeChannelId === 'all';
    const stageCells = isShorts
      ? `
        <td class="col-check">${renderCheckBtn(v.id, 'capcut', v.capcut)}</td>
        <td class="col-check">${renderCheckBtn(v.id, 'youtubeUpload', v.youtubeUpload)}</td>
      `
      : `
        <td class="col-check">${renderCheckBtn(v.id, 'script', v.script)}</td>
        <td class="col-check">${renderCheckBtn(v.id, 'images', v.images)}</td>
        <td class="col-check">${renderCheckBtn(v.id, 'elevenlabs', v.elevenlabs)}</td>
        <td class="col-check">${renderCheckBtn(v.id, 'music', v.music)}</td>
        <td class="col-check">${renderCheckBtn(v.id, 'capcut', v.capcut)}</td>
        <td class="col-check">${renderCheckBtn(v.id, 'youtubeUpload', v.youtubeUpload)}</td>
      `;

    return `
      <tr id="row_${v.id}" class="${done ? 'row-done' : ''}">
        <td class="col-no">#${v.number}</td>
        <td class="col-title">
          <div class="video-main-title">${escapeHtml(v.title)}</div>
          <div class="video-sub-info">
            ${showChannelBadge ? `<span class="channel-inline-badge">📺 ${escapeHtml(getChannelName(v.channelId))}</span>` : ''}
            <span>📁 ${escapeHtml(v.yearEra)}</span>
            ${v.notes ? `<span class="note-inline">📌 ${escapeHtml(v.notes)}</span>` : ''}
          </div>
        </td>
        ${stageCells}
        <td class="col-ad">
          <div class="ad-inline-wrap">
            <button type="button" class="ad-toggle-btn ${v.adEnabled ? 'active' : ''}" onclick="toggleVideoAd('${v.id}')" title="${v.adEnabled ? 'Reklam verildi ✅ (Kaldırmak için tıkla)' : 'Reklam verilmedi (İşaretlemek için tıkla)'}">
              📢
            </button>
            <input type="number" class="ad-amount-input ${v.adEnabled ? 'has-ad' : ''}" min="0" step="0.01" placeholder="0 ₺" value="${Number(v.adSpendTL) > 0 ? v.adSpendTL : ''}" onchange="updateVideoAdSpend('${v.id}', this.value)" title="Bu video için harcanan reklam tutarı (TL)" />
          </div>
        </td>
        <td class="col-date">
          <div class="date-inline-wrap">
            <input type="date" class="inline-input" value="${v.publishDate || ''}" onchange="updateField('${v.id}', 'publishDate', this.value)" />
            <input type="time" class="inline-input" value="${v.publishTime || ''}" onchange="updateField('${v.id}', 'publishTime', this.value)" />
          </div>
        </td>
        <td class="col-status">
          <select class="status-select st-${v.publishStatus}" onchange="updateField('${v.id}', 'publishStatus', this.value)">
            <option value="draft" ${v.publishStatus === 'draft' ? 'selected' : ''}>⏳ Hazırlanıyor</option>
            <option value="scheduled" ${v.publishStatus === 'scheduled' ? 'selected' : ''}>⏰ Planlandı</option>
            <option value="published" ${v.publishStatus === 'published' ? 'selected' : ''}>🟢 Yayında</option>
          </select>
        </td>
        <td class="col-action">
          <button class="edit-icon-btn" onclick="openModal('${v.id}')" title="Düzenle / Not Ekle">✏️</button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderCheckBtn(id, key, val) {
  return `
    <button type="button" class="check-btn ${val ? 'done' : ''}" onclick="toggleCheck('${id}', '${key}')">
      ${val ? '✅ Tamam' : '⬜ Bekliyor'}
    </button>
  `;
}

window.toggleCheck = function(id, key) {
  const v = videos.find(x => x.id === id);
  if (!v) return;
  v[key] = !v[key];
  if (key === 'youtubeUpload' && v.youtubeUpload && v.publishStatus === 'draft') {
    v.publishStatus = 'scheduled';
  }
  renderAll();
  saveState();
};

window.updateField = function(id, field, val) {
  const v = videos.find(x => x.id === id);
  if (!v) return;
  v[field] = val;
  if (field === 'publishStatus' && (val === 'scheduled' || val === 'published')) {
    v.youtubeUpload = true;
  }
  renderAll();
  saveState();
};

window.toggleVideoAd = function(id) {
  const v = videos.find(x => x.id === id);
  if (!v) return;
  v.adEnabled = !v.adEnabled;
  if (v.adEnabled && !v.adMonth) {
    v.adMonth = getVideoAdMonth(v);
  }
  renderAll();
  saveState();
};

window.updateVideoAdSpend = function(id, rawVal) {
  const v = videos.find(x => x.id === id);
  if (!v) return;
  const num = parseFloat(rawVal);
  v.adSpendTL = (!isNaN(num) && num > 0) ? Math.round(num * 100) / 100 : 0;
  if (v.adSpendTL > 0) {
    v.adEnabled = true;
    if (!v.adMonth) v.adMonth = getVideoAdMonth(v);
  }
  renderAll();
  saveState();
};

window.openMultiAdModal = function(videoId, code) {
  const mv = multiVideos.find(x => x.id === videoId);
  const ch = MULTI_CHANNELS.find(c => c.code === code);
  if (!mv || !ch) return;
  if (!mv.ads) mv.ads = createEmptyMultiAds();
  const adObj = mv.ads[code] || { enabled: false, amountTL: 0, month: '' };
  const defaultMonth = adObj.month || (mv.publishDate ? mv.publishDate.slice(0, 7) : getCurrentYM());

  document.getElementById('multiAdModalTitle').textContent = `📢 ${ch.flag} ${ch.code} — Reklam Harcaması`;
  document.getElementById('multiAdVideoId').value = mv.id;
  document.getElementById('multiAdChannelCode').value = code;
  document.getElementById('multiAdInfoBanner').innerHTML = `
    <strong>#${mv.number} — ${escapeHtml(mv.title)}</strong>
    <span>${ch.flag} ${escapeHtml(ch.name)} (${escapeHtml(ch.handle)})</span>
  `;
  document.getElementById('multiAdEnabledChk').checked = !!adObj.enabled;
  document.getElementById('multiAdAmountInput').value = Number(adObj.amountTL) > 0 ? adObj.amountTL : '';
  document.getElementById('multiAdMonthInput').value = defaultMonth;
  document.getElementById('multiAdModal').classList.remove('hidden');
  setTimeout(() => document.getElementById('multiAdAmountInput').focus(), 40);
};

function closeMultiAdModal() {
  document.getElementById('multiAdModal').classList.add('hidden');
}

window.updateMonthlyRate = function(ym, rawVal) {
  const num = parseFloat(rawVal);
  if (isNaN(num) || num <= 0) return;
  monthlyRates[ym] = Math.round(num * 100) / 100;
  if (ym === getCurrentYM()) {
    monthlyRates.default = monthlyRates[ym];
  }
  renderAdFooterBar();
  if (!document.getElementById('adSummaryModal').classList.contains('hidden')) {
    renderAdSummaryModal();
  }
  if (activeChannelId === 'multi_youtube') {
    renderMultiYoutubeTable();
  }
  saveState();
};

function renderAdFooterBar() {
  const bar = document.getElementById('adFooterBar');
  if (!bar) return;

  const curYM = getCurrentYM();
  const curRate = getRateForMonth(curYM);
  let adCount = 0;
  let noAdCount = 0;
  let totalTL = 0;
  let totalUSD = 0;
  let scopeLabel = '';

  if (activeChannelId === 'multi_youtube') {
    scopeLabel = '🌍 Multi YouTube (10 Kanal)';
    multiVideos.forEach(mv => {
      MULTI_CHANNELS.forEach(ch => {
        const entry = mv.ads && mv.ads[ch.code];
        if (entry && entry.enabled) {
          adCount++;
          const amt = Number(entry.amountTL) || 0;
          totalTL += amt;
          totalUSD += amt / getRateForMonth(getMultiAdMonth(mv, ch.code));
        } else {
          noAdCount++;
        }
      });
    });
  } else {
    scopeLabel = activeChannelId === 'all' ? '🌐 Tüm Tekli Kanallar' : `📺 ${getActiveChannelObj().name}`;
    const list = getChannelVideos();
    list.forEach(v => {
      if (v.adEnabled) {
        adCount++;
        const amt = Number(v.adSpendTL) || 0;
        totalTL += amt;
        totalUSD += amt / getRateForMonth(getVideoAdMonth(v));
      } else {
        noAdCount++;
      }
    });
  }

  bar.innerHTML = `
    <div class="ad-footer-left">
      <span style="font-weight:800; color:#e2e8f0;">${escapeHtml(scopeLabel)} Reklam Dip Toplamı:</span>
      <span class="ad-stat-chip">📢 Reklamlı: <strong>${adCount}</strong></span>
      <span class="ad-stat-chip" style="cursor:pointer;" onclick="quickFilterNoAds()" title="Reklam verilmeyenleri listele">⬜ Reklamsız: <strong>${noAdCount}</strong></span>
      <span class="ad-stat-chip tl-chip">💰 Toplam: <strong>${formatTL(totalTL)}</strong></span>
      <span class="ad-stat-chip usd-chip">💵 Dolar Karşılığı: <strong>${formatUSD(totalUSD)}</strong></span>
    </div>
    <div class="ad-footer-right">
      <div class="rate-inline-box" title="${formatMonthLabel(curYM)} ayı için USD/TRY kuru">
        <span>💱 ${curYM} Kuru:</span>
        <input type="number" class="rate-inline-input" step="0.01" min="1" value="${curRate}" onchange="updateMonthlyRate('${curYM}', this.value)" />
        <span>₺</span>
      </div>
      <button type="button" class="btn btn-sm btn-channel-add" onclick="openAdSummaryModal()">
        📊 Aylık Kur & Tüm Kanallar Özeti
      </button>
    </div>
  `;
}

window.quickFilterNoAds = function() {
  if (activeChannelId === 'multi_youtube') {
    currentFilter = 'missing_ads';
    multiMissingChannelFilter = null;
  } else {
    currentFilter = 'missing_ad';
  }
  renderFilterPills();
  renderPacketBar();
  renderTable();
};

window.openAdSummaryModal = function() {
  renderAdSummaryModal();
  document.getElementById('adSummaryModal').classList.remove('hidden');
};

function closeAdSummaryModal() {
  document.getElementById('adSummaryModal').classList.add('hidden');
}

function renderAdSummaryModal() {
  const container = document.getElementById('adSummaryContent');
  if (!container) return;

  const curYM = getCurrentYM();
  const monthMap = {}; // ym -> { tl, count }
  monthMap[curYM] = { tl: 0, count: 0 };

  const channelRows = [];
  let grandTL = 0;
  let grandUSD = 0;
  let grandAdCount = 0;
  let grandNoAdCount = 0;

  // 1. Tekli kanallar
  channels.forEach(ch => {
    const list = videos.filter(v => v.channelId === ch.id);
    let chTL = 0, chUSD = 0, chAds = 0, chNoAds = 0;
    list.forEach(v => {
      if (v.adEnabled) {
        chAds++;
        const amt = Number(v.adSpendTL) || 0;
        const ym = getVideoAdMonth(v);
        const rate = getRateForMonth(ym);
        chTL += amt;
        chUSD += amt / rate;
        if (!monthMap[ym]) monthMap[ym] = { tl: 0, count: 0 };
        monthMap[ym].tl += amt;
        monthMap[ym].count += 1;
      } else {
        chNoAds++;
      }
    });
    grandTL += chTL;
    grandUSD += chUSD;
    grandAdCount += chAds;
    grandNoAdCount += chNoAds;
    channelRows.push({
      label: `📺 ${ch.name}`,
      ads: chAds,
      noAds: chNoAds,
      tl: chTL,
      usd: chUSD
    });
  });

  // 2. Multi YouTube (10 Kanal ayrı ayrı)
  MULTI_CHANNELS.forEach(mc => {
    let chTL = 0, chUSD = 0, chAds = 0, chNoAds = 0;
    multiVideos.forEach(mv => {
      const entry = mv.ads && mv.ads[mc.code];
      if (entry && entry.enabled) {
        chAds++;
        const amt = Number(entry.amountTL) || 0;
        const ym = getMultiAdMonth(mv, mc.code);
        const rate = getRateForMonth(ym);
        chTL += amt;
        chUSD += amt / rate;
        if (!monthMap[ym]) monthMap[ym] = { tl: 0, count: 0 };
        monthMap[ym].tl += amt;
        monthMap[ym].count += 1;
      } else {
        chNoAds++;
      }
    });
    grandTL += chTL;
    grandUSD += chUSD;
    grandAdCount += chAds;
    grandNoAdCount += chNoAds;
    channelRows.push({
      label: `${mc.flag} ${mc.code} — ${mc.name}`,
      ads: chAds,
      noAds: chNoAds,
      tl: chTL,
      usd: chUSD
    });
  });

  const sortedMonths = Object.keys(monthMap).sort();
  let monthTotalTL = 0;
  let monthTotalUSD = 0;
  const monthRowsHtml = sortedMonths.map(ym => {
    const info = monthMap[ym];
    const rate = getRateForMonth(ym);
    const usd = info.tl / rate;
    monthTotalTL += info.tl;
    monthTotalUSD += usd;
    return `
      <tr>
        <td><strong>${formatMonthLabel(ym)}</strong></td>
        <td class="num">${info.count} reklam</td>
        <td class="num" style="color:#e9d5ff; font-weight:700;">${formatTL(info.tl)}</td>
        <td class="num">
          <input type="number" class="rate-inline-input" step="0.01" min="1" value="${rate}" onchange="updateMonthlyRate('${ym}', this.value)" /> ₺
        </td>
        <td class="num" style="color:#34d399; font-weight:800;">${formatUSD(usd)}</td>
      </tr>
    `;
  }).join('');

  const chRowsHtml = channelRows.map(r => `
    <tr>
      <td>${escapeHtml(r.label)}</td>
      <td class="num" style="color:#c4b5fd;">${r.ads}</td>
      <td class="num" style="color:#94a3b8;">${r.noAds}</td>
      <td class="num" style="color:#e9d5ff; font-weight:700;">${formatTL(r.tl)}</td>
      <td class="num" style="color:#34d399; font-weight:700;">${formatUSD(r.usd)}</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="ad-grand-cards">
      <div class="ad-grand-card">
        <div class="lbl">💰 Genel Toplam (TL)</div>
        <div class="val" style="color:#e9d5ff;">${formatTL(grandTL)}</div>
      </div>
      <div class="ad-grand-card">
        <div class="lbl">💵 Genel Toplam (USD)</div>
        <div class="val" style="color:#34d399;">${formatUSD(grandUSD)}</div>
      </div>
      <div class="ad-grand-card">
        <div class="lbl">📢 Reklam Verilen</div>
        <div class="val" style="color:#60a5fa;">${grandAdCount}</div>
      </div>
      <div class="ad-grand-card">
        <div class="lbl">⬜ Reklam Verilmeyen</div>
        <div class="val" style="color:#fbbf24;">${grandNoAdCount}</div>
      </div>
    </div>

    <div>
      <div class="ad-section-title">🗓️ Aylık Reklam Harcaması & O Aya Ait USD/TRY Kuru</div>
      <table class="ad-mini-table">
        <thead>
          <tr>
            <th>Ay</th>
            <th class="num">Reklam Adedi</th>
            <th class="num">Toplam (TL)</th>
            <th class="num">O Ayın Kuru (USD/TRY)</th>
            <th class="num">Dolar Karşılığı ($)</th>
          </tr>
        </thead>
        <tbody>${monthRowsHtml}</tbody>
        <tfoot>
          <tr>
            <td>GENEL DİP TOPLAM</td>
            <td class="num">${grandAdCount} reklam</td>
            <td class="num" style="color:#e9d5ff;">${formatTL(monthTotalTL)}</td>
            <td class="num">—</td>
            <td class="num" style="color:#34d399;">${formatUSD(monthTotalUSD)}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <div>
      <div class="ad-section-title">📺 Kanal Bazlı Reklam Harcamaları (Tüm Kanallar)</div>
      <table class="ad-mini-table">
        <thead>
          <tr>
            <th>Kanal</th>
            <th class="num">Reklamlı</th>
            <th class="num">Reklamsız</th>
            <th class="num">Toplam (TL)</th>
            <th class="num">Toplam (USD)</th>
          </tr>
        </thead>
        <tbody>${chRowsHtml}</tbody>
        <tfoot>
          <tr>
            <td>TÜM KANALLAR TOPLAMI</td>
            <td class="num">${grandAdCount}</td>
            <td class="num">${grandNoAdCount}</td>
            <td class="num" style="color:#e9d5ff;">${formatTL(grandTL)}</td>
            <td class="num" style="color:#34d399;">${formatUSD(grandUSD)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;
}

function populateChannelSelect(selectedId) {
  const sel = document.getElementById('formChannelId');
  sel.innerHTML = channels.map(ch => `
    <option value="${ch.id}" ${ch.id === selectedId ? 'selected' : ''}>📺 ${escapeHtml(ch.name)}</option>
  `).join('');
}

window.openModal = function(id) {
  const modal = document.getElementById('videoModal');
  const delBtn = document.getElementById('deleteVideoBtn');
  const targetChId = activeChannelId === 'all' ? channels[0].id : activeChannelId;
  const chObj = channels.find(c => c.id === targetChId) || channels[0];

  if (!id) {
    const chVids = videos.filter(v => v.channelId === targetChId);
    const nextNo = chVids.length ? Math.max(...chVids.map(v => v.number)) + 1 : 1;
    document.getElementById('modalTitle').textContent = 'Yeni Video Ekle';
    document.getElementById('formVideoId').value = '';
    populateChannelSelect(targetChId);
    document.getElementById('formVideoNumber').value = nextNo;
    document.getElementById('formYearEra').value = '';
    document.getElementById('formTitle').value = '';
    document.getElementById('formPublishDate').value = formatYMD(new Date());
    document.getElementById('formPublishTime').value = chObj.defaultTime || '03:00';
    document.getElementById('formAdSpendTL').value = '';
    document.getElementById('formAdMonth').value = getCurrentYM();
    document.getElementById('formNotes').value = '';
    delBtn.style.display = 'none';
  } else {
    const v = videos.find(x => x.id === id);
    if (!v) return;
    document.getElementById('modalTitle').textContent = `Video #${v.number} Düzenle`;
    document.getElementById('formVideoId').value = v.id;
    populateChannelSelect(v.channelId || targetChId);
    document.getElementById('formVideoNumber').value = v.number;
    document.getElementById('formYearEra').value = v.yearEra || '';
    document.getElementById('formTitle').value = v.title || '';
    document.getElementById('formPublishDate').value = v.publishDate || '';
    document.getElementById('formPublishTime').value = v.publishTime || '03:00';
    document.getElementById('formAdSpendTL').value = Number(v.adSpendTL) > 0 ? v.adSpendTL : '';
    document.getElementById('formAdMonth').value = getVideoAdMonth(v);
    document.getElementById('formNotes').value = v.notes || '';
    delBtn.style.display = 'inline-flex';
  }
  modal.classList.remove('hidden');
};

function closeModal() {
  document.getElementById('videoModal').classList.add('hidden');
}

function openChannelModal(isEdit) {
  const modal = document.getElementById('channelModal');
  const delBtn = document.getElementById('deleteChannelBtn');
  if (isEdit && activeChannelId !== 'all') {
    const ch = getActiveChannelObj();
    document.getElementById('channelModalTitle').textContent = 'Kanalı Düzenle';
    document.getElementById('channelFormId').value = ch.id;
    document.getElementById('channelFormName').value = ch.name;
    document.getElementById('channelFormTime').value = ch.defaultTime || '03:00';
    delBtn.style.display = channels.length > 1 ? 'inline-flex' : 'none';
  } else {
    document.getElementById('channelModalTitle').textContent = 'Yeni Kanal Ekle';
    document.getElementById('channelFormId').value = '';
    document.getElementById('channelFormName').value = '';
    document.getElementById('channelFormTime').value = '03:00';
    delBtn.style.display = 'none';
  }
  modal.classList.remove('hidden');
}

function closeChannelModal() {
  document.getElementById('channelModal').classList.add('hidden');
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderAll() {
  renderChannelBar();
  renderSummary();
  renderFilterPills();
  renderPacketBar();
  renderTable();
  renderAdFooterBar();
}

window.cycleSortMode = function() {
  if (sortMode === 'num_asc') sortMode = 'num_desc';
  else if (sortMode === 'num_desc') sortMode = 'date_asc';
  else sortMode = 'num_asc';
  updateSortLabel();
  renderTable();
};

let appStarted = false;

function startMainApp() {
  document.getElementById('authOverlay').classList.add('hidden');
  document.getElementById('appContainer').classList.remove('hidden');
  if (!appStarted) {
    appStarted = true;
    loadState();
    renderAll();
    initFirebaseRealtimeSync();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const savedHash = localStorage.getItem(AUTH_STORAGE_KEY) || sessionStorage.getItem(AUTH_STORAGE_KEY);
  if (savedHash === EXPECTED_AUTH_HASH) {
    startMainApp();
  } else {
    const pwdInput = document.getElementById('authPasswordInput');
    if (pwdInput) pwdInput.focus();
  }

  document.getElementById('authForm').addEventListener('submit', async e => {
    e.preventDefault();
    const pwd = document.getElementById('authPasswordInput').value.trim();
    const remember = document.getElementById('authRememberChk').checked;
    const errEl = document.getElementById('authErrorMsg');

    const inputHash = await sha256Hex(pwd);
    if (inputHash === EXPECTED_AUTH_HASH) {
      errEl.classList.add('hidden');
      if (remember) {
        localStorage.setItem(AUTH_STORAGE_KEY, inputHash);
      } else {
        sessionStorage.setItem(AUTH_STORAGE_KEY, inputHash);
      }
      document.getElementById('authPasswordInput').value = '';
      startMainApp();
    } else {
      errEl.classList.remove('hidden');
      document.getElementById('authPasswordInput').select();
    }
  });

  const lockBtn = document.getElementById('lockAppBtn');
  if (lockBtn) {
    lockBtn.addEventListener('click', () => {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      document.getElementById('appContainer').classList.add('hidden');
      document.getElementById('authOverlay').classList.remove('hidden');
      const pwdInput = document.getElementById('authPasswordInput');
      if (pwdInput) pwdInput.focus();
    });
  }

  document.getElementById('searchInput').addEventListener('input', e => {
    searchQuery = e.target.value.trim();
    renderTable();
  });

  const sortBtn = document.getElementById('sortToggleBtn');
  if (sortBtn) sortBtn.addEventListener('click', window.cycleSortMode);

  const jumpBtn = document.getElementById('jumpNextBtn');
  if (jumpBtn) {
    jumpBtn.addEventListener('click', () => {
      const nextIncomplete = activeChannelId === 'multi_youtube'
        ? getSortedVideos(multiVideos).find(mv => !isMultiRowDone(mv))
        : getSortedVideos(getChannelVideos()).find(v => !isRowDone(v));
      if (!nextIncomplete) return;
      const rowEl = document.getElementById('row_' + nextIncomplete.id);
      if (rowEl) {
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        rowEl.classList.remove('row-highlight');
        void rowEl.offsetWidth;
        rowEl.classList.add('row-highlight');
      }
    });
  }

  document.getElementById('defaultTimeInput').addEventListener('change', e => {
    const val = e.target.value || '03:00';
    const ch = getActiveChannelObj();
    if (ch) ch.defaultTime = val;
    saveState();
  });

  document.getElementById('autoScheduleBtn').addEventListener('click', () => {
    const ch = getActiveChannelObj();
    const targetTime = (ch && ch.defaultTime) || document.getElementById('defaultTimeInput').value || '03:00';
    const targetList = getChannelVideos().sort((a, b) => a.number - b.number);
    const start = new Date();
    targetList.forEach((v, idx) => {
      const d = new Date(start);
      d.setDate(d.getDate() + idx);
      v.publishDate = formatYMD(d);
      v.publishTime = targetTime;
    });
    renderAll();
    saveState();
  });

  // Video Modal Events
  document.getElementById('addVideoBtn').addEventListener('click', () => {
    if (activeChannelId === 'multi_youtube') {
      openMultiModal(null);
    } else {
      openModal(null);
    }
  });
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeModal);

  // Multi YouTube Modal Events
  document.getElementById('closeMultiModalBtn').addEventListener('click', closeMultiModal);
  document.getElementById('cancelMultiModalBtn').addEventListener('click', closeMultiModal);

  document.getElementById('multiVideoForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('multiFormId').value;
    const number = Number(document.getElementById('multiFormNumber').value) || 1;
    const publishDate = document.getElementById('multiFormDate').value;
    const title = document.getElementById('multiFormTitle').value.trim();
    const subtitle = document.getElementById('multiFormSubtitle').value.trim();
    const notes = document.getElementById('multiFormNotes').value.trim();

    if (id) {
      const mv = multiVideos.find(x => x.id === id);
      if (mv) Object.assign(mv, { number, publishDate, title, subtitle, notes });
    } else {
      multiVideos.push({
        id: 'mv_' + Date.now(),
        number,
        title,
        subtitle,
        publishDate,
        notes,
        edits: createEmptyMultiFlags(),
        uploads: createEmptyMultiFlags(),
        ads: createEmptyMultiAds()
      });
    }
    closeMultiModal();
    renderAll();
    saveState();
  });

  document.getElementById('deleteMultiVideoBtn').addEventListener('click', () => {
    const id = document.getElementById('multiFormId').value;
    multiVideos = multiVideos.filter(x => x.id !== id);
    closeMultiModal();
    renderAll();
    saveState();
  });

  // Multi Channel Phone Verification & Secret Note Modal Events
  document.getElementById('closeMultiChInfoBtn').addEventListener('click', closeMultiChannelInfoModal);
  document.getElementById('cancelMultiChInfoBtn').addEventListener('click', closeMultiChannelInfoModal);

  document.getElementById('multiChannelInfoForm').addEventListener('submit', e => {
    e.preventDefault();
    const code = document.getElementById('multiChInfoCode').value;
    if (!code) return;
    const phoneNumber = document.getElementById('multiChPhoneNumber').value.trim();
    const emailNote = document.getElementById('multiChEmailNote').value.trim();
    const notes = document.getElementById('multiChNotes').value.trim();
    const phoneVerified = document.getElementById('multiChPhoneVerified').checked;

    multiChannelMeta[code] = {
      phoneVerified,
      phoneNumber,
      emailNote,
      notes
    };
    closeMultiChannelInfoModal();
    renderAll();
    saveState();
  });

  // Multi Channel Ad Spend Modal Events
  document.getElementById('closeMultiAdModalBtn').addEventListener('click', closeMultiAdModal);
  document.getElementById('cancelMultiAdBtn').addEventListener('click', closeMultiAdModal);

  document.getElementById('multiAdAmountInput').addEventListener('input', e => {
    const val = parseFloat(e.target.value);
    if (!isNaN(val) && val > 0) {
      document.getElementById('multiAdEnabledChk').checked = true;
    }
  });

  document.getElementById('multiAdForm').addEventListener('submit', e => {
    e.preventDefault();
    const videoId = document.getElementById('multiAdVideoId').value;
    const code = document.getElementById('multiAdChannelCode').value;
    const mv = multiVideos.find(x => x.id === videoId);
    if (!mv || !code) return;
    if (!mv.ads) mv.ads = createEmptyMultiAds();
    const rawAmt = parseFloat(document.getElementById('multiAdAmountInput').value);
    const amountTL = (!isNaN(rawAmt) && rawAmt > 0) ? Math.round(rawAmt * 100) / 100 : 0;
    const enabled = document.getElementById('multiAdEnabledChk').checked || amountTL > 0;
    const month = document.getElementById('multiAdMonthInput').value || getCurrentYM();
    mv.ads[code] = { enabled, amountTL, month };
    closeMultiAdModal();
    renderAll();
    saveState();
  });

  document.getElementById('clearMultiAdBtn').addEventListener('click', () => {
    const videoId = document.getElementById('multiAdVideoId').value;
    const code = document.getElementById('multiAdChannelCode').value;
    const mv = multiVideos.find(x => x.id === videoId);
    if (!mv || !code) return;
    if (!mv.ads) mv.ads = createEmptyMultiAds();
    mv.ads[code] = { enabled: false, amountTL: 0, month: '' };
    closeMultiAdModal();
    renderAll();
    saveState();
  });

  // Ad Summary Modal Events
  document.getElementById('closeAdSummaryBtn').addEventListener('click', closeAdSummaryModal);
  document.getElementById('doneAdSummaryBtn').addEventListener('click', closeAdSummaryModal);

  document.getElementById('videoForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('formVideoId').value;
    const channelId = document.getElementById('formChannelId').value;
    const number = Number(document.getElementById('formVideoNumber').value) || 1;
    const yearEra = document.getElementById('formYearEra').value.trim();
    const title = document.getElementById('formTitle').value.trim();
    const publishDate = document.getElementById('formPublishDate').value;
    const publishTime = document.getElementById('formPublishTime').value;
    const rawAd = parseFloat(document.getElementById('formAdSpendTL').value);
    const adSpendTL = (!isNaN(rawAd) && rawAd > 0) ? Math.round(rawAd * 100) / 100 : 0;
    const adMonth = document.getElementById('formAdMonth').value || '';
    const notes = document.getElementById('formNotes').value.trim();

    if (id) {
      const v = videos.find(x => x.id === id);
      if (v) {
        const adEnabled = adSpendTL > 0 ? true : v.adEnabled;
        Object.assign(v, { channelId, number, yearEra, title, publishDate, publishTime, adEnabled, adSpendTL, adMonth, notes });
      }
    } else {
      videos.push({
        id: 'v_' + Date.now(),
        channelId,
        number,
        yearEra,
        title,
        script: false,
        images: false,
        elevenlabs: false,
        music: false,
        capcut: false,
        youtubeUpload: false,
        adEnabled: adSpendTL > 0,
        adSpendTL,
        adMonth,
        publishDate,
        publishTime,
        publishStatus: 'draft',
        notes
      });
    }
    closeModal();
    renderAll();
    saveState();
  });

  document.getElementById('deleteVideoBtn').addEventListener('click', () => {
    const id = document.getElementById('formVideoId').value;
    videos = videos.filter(x => x.id !== id);
    closeModal();
    renderAll();
    saveState();
  });

  // Channel Modal Events
  document.getElementById('addChannelBtn').addEventListener('click', () => openChannelModal(false));
  document.getElementById('editChannelBtn').addEventListener('click', () => openChannelModal(true));
  document.getElementById('closeChannelModalBtn').addEventListener('click', closeChannelModal);
  document.getElementById('cancelChannelModalBtn').addEventListener('click', closeChannelModal);

  document.getElementById('channelForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('channelFormId').value;
    const name = document.getElementById('channelFormName').value.trim();
    const defaultTime = document.getElementById('channelFormTime').value || '03:00';
    if (!name) return;

    if (id) {
      const ch = channels.find(c => c.id === id);
      if (ch) {
        ch.name = name;
        ch.defaultTime = defaultTime;
      }
    } else {
      const newId = 'ch_' + Date.now();
      channels.push({ id: newId, name, defaultTime });
      activeChannelId = newId;
    }
    syncDefaultTimeInput();
    closeChannelModal();
    renderAll();
    saveState();
  });

  document.getElementById('deleteChannelBtn').addEventListener('click', () => {
    const id = document.getElementById('channelFormId').value;
    if (!id || channels.length <= 1) return;
    channels = channels.filter(c => c.id !== id);
    videos = videos.filter(v => v.channelId !== id);
    activeChannelId = channels[0].id;
    syncDefaultTimeInput();
    closeChannelModal();
    renderAll();
    saveState();
  });

  // Export & Import
  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ channels, videos, multiVideos, multiChannelMeta, monthlyRates }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `youtube-takip-${formatYMD(new Date())}.json`;
    a.click();
  });

  document.getElementById('importInput').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (Array.isArray(parsed)) {
          videos = parsed;
          ensureVideoFieldsAndBatches();
        } else if (parsed && Array.isArray(parsed.videos)) {
          if (Array.isArray(parsed.channels) && parsed.channels.length > 0) {
            channels = parsed.channels;
          }
          videos = parsed.videos;
          ensureVideoFieldsAndBatches();
          if (Array.isArray(parsed.multiVideos)) {
            multiVideos = parsed.multiVideos;
          }
          if (parsed.multiChannelMeta && typeof parsed.multiChannelMeta === 'object') {
            multiChannelMeta = parsed.multiChannelMeta;
          }
          if (parsed.monthlyRates && typeof parsed.monthlyRates === 'object') {
            monthlyRates = parsed.monthlyRates;
          }
          ensureMultiVideoFields();
        }
        renderAll();
        saveState();
      } catch (err) {}
    };
    r.readAsText(f);
  });
});
