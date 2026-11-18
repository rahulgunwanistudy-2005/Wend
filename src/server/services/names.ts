const forbidden = /(?:fuck|shit|bitch|cunt|nigg|fagg|rape|whore|porn|https?|www)/i;

export interface Nomination {
  body: string;
  score: number;
  id: string;
  user?: string;
  at: number;
}

export function selectName(replies: readonly Nomination[]) {
  return replies.map((reply) => ({ ...reply, name: reply.body.normalize('NFKC').trim().replace(/ +/g, ' ') }))
    .filter(({ name }) => name.length >= 3 && name.length <= 24 &&
      /^\p{L}[\p{L} '\u2019-]*\p{L}$/u.test(name) && !forbidden.test(name) && !/^u[ -]/i.test(name))
    .sort((a, b) => b.score - a.score || a.at - b.at || a.id.localeCompare(b.id))[0];
}
