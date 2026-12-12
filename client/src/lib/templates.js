/** Starter presets for the Create Game form. They only prefill fields; everything stays editable. */
export const TEMPLATES = {
  simulator: { genre: 'Simulator', mechanics: ['Collect resources by clicking/tapping', 'Sell resources for currency', 'Buy upgrades that multiply collection', 'Rebirth for permanent multipliers'], audience: 'Ages 9-15, casual' },
  tycoon: { genre: 'Tycoon', mechanics: ['Claim a personal plot', 'Droppers generate income', 'Buy buttons unlock new machines', 'Income upgrades and expansions'], audience: 'Ages 9-15, casual' },
  survival: { genre: 'Survival', mechanics: ['Gather wood and stone', 'Craft tools and shelter', 'Hunger and health meters', 'Night waves of enemies'], audience: 'Ages 12+, mid-core' },
  adventure: { genre: 'Adventure', mechanics: ['Explore zones', 'Simple quests from NPCs', 'Collectible relics', 'Checkpoint progression'], audience: 'Ages 9+, casual' },
  horror: { genre: 'Horror', mechanics: ['Flashlight battery management', 'Find keys to escape', 'Monster that patrols and chases', 'Hiding spots'], audience: 'Ages 13+, mid-core' },
  rpg: { genre: 'RPG', mechanics: ['Melee combat with cooldowns', 'XP and levels', 'Equipment with stats', 'Enemy camps with loot'], audience: 'Ages 12+, mid-core' },
  strategy: { genre: 'Strategy', mechanics: ['Build structures on a grid', 'Resource economy', 'Train units', 'Capture points'], audience: 'Ages 12+, mid-core' },
  custom: { genre: '', mechanics: [], audience: '' },
};
