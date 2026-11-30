// Condensed, server-side copy of the format/legal context given to the AI
// for api/reco.js. Kept intentionally small (names only, not full specs) —
// this is LLM context, not a data source of truth. The authoritative data
// lives in assets/js/app.js (P, LEGAL_DATA); keep this loosely in sync when
// those change materially (new platform, new major legal rule).

const PLATFORM_FORMATS = {
  facebook: ['Image Unique', 'Carrousel', 'Collection', 'Stories/Reels vidéo', 'Vidéo In-Feed'],
  instagram: ['Image Unique', 'Carrousel', 'Stories', 'Reels', 'Collection'],
  youtube: ['Instream Skippable', 'Bumper Ad (6s)', 'Non-Skippable', 'In-Feed'],
  linkedin: ['Image Sponsorisée', 'Carrousel', 'Vidéo Sponsorisée', 'Message Ads', 'Document Ads'],
  tiktok: ['In-Feed Vidéo', 'TopView', 'Spark Ads', 'Branded Hashtag Challenge'],
  reddit: ['Promoted Post', 'Promoted Video'],
  pinterest: ['Pin Standard', 'Vidéo Pin', 'Collections', 'Max Width Video'],
  snapchat: ['Snap Ad (Stories)', 'Collection Ads', 'Lens / Filtres']
};

const LEGAL_HIGHLIGHTS = [
  "Loi Évin : publicité alcool réservée aux ciblages +18 ans, mention légale obligatoire, aucune promesse de performance sociale liée à l'alcool.",
  "Loi Sapin : transparence des frais d'agence et des marges sur l'achat média vis-à-vis de l'annonceur.",
  "RGPD : consentement explicite requis avant tout pixel/cookie publicitaire et pour les audiences CRM importées.",
  "Loi Influenceurs (2023) : mention \"Publicité\" ou \"Collaboration commerciale\" obligatoire sur tout contenu sponsorisé ou boosté.",
  "Secteurs réglementés : jeux d'argent réservés aux opérateurs agréés ANJ, médicaments sur ordonnance interdits, crédit à la consommation soumis à la loi Lagarde, publicité interdite ciblant les moins de 13 ans."
];

module.exports = { PLATFORM_FORMATS, LEGAL_HIGHLIGHTS };
