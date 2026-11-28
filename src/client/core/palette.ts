/**
 * Cohesive muted color palette for Something isoff Phase 1.
 * Lighting convention: soft atmospheric key light from top-left (-X, -Y),
 * giving top faces the lightest tone, front faces mid-tone, and right side faces shadow tone.
 */
export const PALETTE = {
  background: 0x20242b,
  backgroundCss: '#20242b',

  // Room architecture
  floorBase: 0xb5a897,
  floorPlank: 0xa99b89,
  floorPlankHighlight: 0xc0b4a4,
  floorEdgeSide: 0x6f685f,
  floorEdgeFront: 0x5c564f,

  wallMain: 0xa3aaa4,
  wallMainTrim: 0x8f9791,
  wallSecondary: 0x818b87,
  wallCap: 0x68716e,
  baseboard: 0x6e7571,

  // Furniture & materials
  woodTop: 0x9b7c60,
  woodFront: 0x8b6d53,
  woodSide: 0x705640,
  woodDark: 0x574231,

  fabricTop: 0x7d95a6,
  fabricFront: 0x71899a,
  fabricSide: 0x5c7282,
  pillow: 0xd5d2c9,
  pillowShadow: 0xb8b5ac,

  darkDetail: 0x414951,
  darkDetailLight: 0x555f68,
  darkDetailDeep: 0x2c3238,

  rugOuter: 0x6d7d82,
  rugInner: 0x859496,
  rugBorder: 0x5a686d,

  windowGlass: 0x9eb2bc,
  windowGlassBright: 0xb8cad3,
  windowFrame: 0x646c6a,

  mirrorGlass: 0xaebcc2,
  mirrorHighlight: 0xcad6db,

  lampShade: 0xd7ccb6,
  lampShadeShadow: 0xbcae95,
  lampGlow: 0xe6cfa0,

  clockFace: 0xd9d6cd,
  clockRim: 0x414951,

  tvScreen: 0x2b323a,
  tvScreenReflection: 0x3b444f,

  // Shadow & UI
  contactShadow: 0x25282d,
  hudText: '#e6e4de',
  hudMuted: '#a3aaa4',
  hudPanel: 0x20242b,
  hudBorder: 0x555f68,

  // Character
  playerSkin: 0xd9bfa3,
  playerSkinShadow: 0xbfa387,
  playerHair: 0x3b3532,
  playerCoat: 0x59656f,
  playerCoatShadow: 0x454f58,
  playerPants: 0x383e46,
  playerShoes: 0x262a30,
  playerAccent: 0xc79b58,
  playerAccentShadow: 0xa88044,
} as const;
