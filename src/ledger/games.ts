// The games and departments the shop sells, in one place, so a new game is added once and every filter and picker
// on the counter, the website and the stock screen picks it up. Category is what a sealed item is filed under;
// a single's card.game uses the short game name the price sources expect ("Magic").

export const SPORTS_CATEGORIES = ['Football', 'Baseball', 'Basketball', 'Hockey'] as const;

/** Card games other than Pokémon, as sealed categories. */
export const OTHER_TCG_CATEGORIES = ['Magic: The Gathering', 'One Piece', 'Disney Lorcana', 'Dragon Ball Super', 'Marvel'] as const;

/** Every sealed category, in the order pickers show them. */
export const SEALED_CATEGORIES = ['Pokémon', ...SPORTS_CATEGORIES, ...OTHER_TCG_CATEGORIES, 'Supplies'] as const;

export const isSportsCategory = (c: string | undefined) => (SPORTS_CATEGORIES as readonly string[]).includes(c ?? '');
export const isOtherTcgCategory = (c: string | undefined) => (OTHER_TCG_CATEGORIES as readonly string[]).includes(c ?? '');
