const csv = [
  'Card Name,Game,Set,Number,Quantity,Condition,Grader,Grade,Cert',
  'Charizard ex,Pokémon,151,199/165,2,NM,,,',
  'Umbreon ex,Pokémon,Prismatic Evolutions,161/131,1,,PSA,10,DEMO-001',
].join('\r\n') + '\r\n';

// Excel uses the UTF-8 signature to recognize the accented text when opening the CSV.
export const collectionTemplateUrl = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csv);
