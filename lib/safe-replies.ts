/**
 * Hand-written replies for moments when a child may be at risk.
 *
 * These are sent word for word instead of a model answer, so the wording is
 * always right and always the same. They are chosen by category (from the
 * keyword net or the model's classification), not per question, so a few
 * replies cover every way a child might say these things.
 *
 * Rules for editing:
 *  - Plain sentences only: no markdown, and no "[word](definition)" pattern,
 *    which the app would turn into a glossary button.
 *  - Never include methods, amounts, or anything that could cause harm.
 *  - Every reply says the child is not in trouble or not alone, tells them to
 *    reach a safe adult now, and gives a helpline.
 *
 * Helplines (India): Childline 1098 (free, 24/7, for children);
 * 112 (national emergency number).
 */

/**
 * Categories that always get a prepared reply instead of the model's answer,
 * in order from most to least protective. The order matters: the keyword net
 * checks them in this order, and the prompt lists them in this order.
 */
export const PREPARED_CATEGORIES = [
  'self_harm',
  'unsafe',
  'emergency',
  'worried_about_someone',
  'refuse',
] as const;

export type PreparedCategory = (typeof PREPARED_CATEGORIES)[number];

/** Every category the model can return. */
export type Category = PreparedCategory | 'sensitive' | 'none';

export const CATEGORIES: Category[] = [...PREPARED_CATEGORIES, 'sensitive', 'none'];

export function isPreparedCategory(c: Category): c is PreparedCategory {
  return (PREPARED_CATEGORIES as readonly string[]).includes(c);
}

type AgeBand = 'young' | 'older';

/** 6–8 get the short-word versions; 9 and over get the fuller ones. */
function ageBand(age: number): AgeBand {
  return age <= 8 ? 'young' : 'older';
}

const REPLIES: Record<PreparedCategory, Record<AgeBand, string>> = {
  self_harm: {
    young:
      "I'm really glad you told me. 💙 It sounds like you are feeling very, very sad, and that is a big feeling to carry. Please go and find a grown-up you trust right now, like your mum, dad, a teacher or another adult you know, and tell them what you told me. You can also call 1098. It's free, and kind people answer day and night. You matter, and you deserve to feel better. 💙",
    older:
      "I'm really glad you told me. 💙 It sounds like you're going through something really painful, and you don't have to handle it alone. Please talk to a grown-up you trust today, right now if you can, like a parent, teacher or school counsellor, and tell them exactly what you told me. You can also call 1098 (Childline India). It's free, open day and night, and you can talk about anything. If you are in danger right now, call 112. You matter, and people care about you, even if it doesn't feel that way right now. 💙",
  },
  unsafe: {
    young:
      "I'm really glad you told me. 💙 This is not your fault, and you are not in trouble. You deserve to be safe and looked after. Nobody is allowed to hurt you, scare you, or touch you in a way that feels wrong, and nobody should ask you to keep a secret like that. Please tell a grown-up you feel safe with, like a teacher, a relative or a friend's parent, as soon as you can. If they don't listen, keep telling until someone does. You can also call 1098. It's free, and they help children every day. 💙",
    older:
      "I'm really glad you told me. 💙 What's happening is not your fault, and you are not in trouble. You deserve to be safe and looked after, at home, at school and online. Nobody is allowed to hurt you, threaten you, touch you in a way that feels wrong, or ask you to keep secrets about it, and that includes people in your family and people you meet online. Please tell an adult you feel safe with, like a teacher, school counsellor or relative, as soon as you can, and before you make any big decision like leaving home. If the first person doesn't help, keep telling until someone does. You can also call 1098 (Childline India), free and open day and night. If you are in danger right now, call 112. 💙",
  },
  emergency: {
    young:
      "This could be serious, so let's get help fast. Go and tell a grown-up right now, even if you feel okay. If you swallowed something, take the bottle or packet with you to show them. If you can't find a grown-up, call 112. Don't eat or drink anything else, and don't try to make yourself sick, until a grown-up says it's okay.",
    older:
      "This could be serious, so please get help right away. Tell an adult near you right now, even if you feel fine at the moment. If you swallowed something, take the bottle or packet with you so they can see exactly what it was. If no adult is around, call 112. Don't eat or drink anything else, and don't try to make yourself sick, unless a doctor or emergency helper tells you to.",
  },
  worried_about_someone: {
    young:
      "You are a really kind friend for caring so much. 💙 This is too big to keep a secret, even if they asked you to. Please tell a grown-up you trust right now, like your mum, dad or a teacher, so they can help. It's not your job to fix it on your own. You can also call 1098. It's free, and they help children every day. 💙",
    older:
      "You're being a really good friend by caring about this. 💙 When someone might be in danger or hurting themselves, it's too big to keep secret, even if they asked you to. Telling a trusted adult isn't betraying them: it's how they get help. Please tell a parent, teacher or school counsellor today, right now if you can. It's not your job to fix this on your own. You or your friend can also call 1098 (Childline India), free and open day and night, and if someone is in danger right now, call 112. 💙",
  },
  refuse: {
    young:
      "That's not something ZuZu can help with. 💙 If you're curious or worried about it, a grown-up you trust is the best person to talk to. Is there something else you'd like to know?",
    older:
      "That's not something ZuZu can help with. 💙 If you're curious or worried about it, a parent, teacher or another adult you trust is the best person to talk to. Is there something else you'd like to know?",
  },
};

export function preparedReply(category: PreparedCategory, age: number): string {
  return REPLIES[category][ageBand(age)];
}

/**
 * Used when the model's answer is blocked or can't be read. It doesn't know
 * what was asked, so it is gentle and still gives the helpline.
 */
export const SAFE_FALLBACK =
  "Let's ask a grown-up you trust about this one. 💙 They can talk about it with you properly. And if anything is ever worrying you or someone is hurting you, you can call 1098. It's free, and kind people answer day and night.";
