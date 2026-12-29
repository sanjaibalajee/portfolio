/** What may be said out loud. Runs on the page, for a quick answer, and again on the server, which has the last word. */

import { isThreat } from './threats'

export const LONGEST = 140

/** Things that take up room without showing, or far too much of it. */
const UNSEEN = /[\p{C}\u115f\u1160\u3164\uffa0\u2800\ufdfd\u{12000}-\u{1254f}]/gu

/** One plain line of at most 140 characters, or null when nothing is left. */
export function tidy(text: string) {
  const line = text
    // Far more than anyone types; keeps a huge paste from costing anything.
    .slice(0, LONGEST * 8)
    .replace(/[\s\u2028\u2029]+/gu, ' ')
    .replace(UNSEEN, '')
    .normalize('NFC')
    // Stacks of accents spill over other people's lines. Indian scripts need up to three marks on a letter.
    .replace(/([\u0300-\u036f\u0483-\u0489\u20d0-\u20ff])[\u0300-\u036f\u0483-\u0489\u20d0-\u20ff]+/gu, '$1')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/ +/g, ' ')
    .trim()
  return Array.from(line).slice(0, LONGEST).join('').trim() || null
}

/** Letters from other alphabets, and digits and signs, that pass for plain ones. */
const LOOKALIKES: Record<string, string> = {
  а: 'a', в: 'b', с: 'c', ԁ: 'd', е: 'e', ѕ: 's', і: 'i', ї: 'i', ј: 'j', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', г: 'r', т: 't', у: 'y', х: 'x', ү: 'y', һ: 'h',
  α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', μ: 'u', ν: 'v', ο: 'o', ρ: 'p', σ: 'o', τ: 't', υ: 'u', χ: 'x', ω: 'w',
  ı: 'i', ɑ: 'a', ɡ: 'g', ø: 'o', đ: 'd', ł: 'l', ß: 'ss', æ: 'ae', ʜ: 'h', ɪ: 'i', ɴ: 'n', ᴀ: 'a', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ᴋ: 'k', ᴏ: 'o', ᴜ: 'u', ᴛ: 't', ꜱ: 's',
  ʙ: 'b', ɢ: 'g', ʟ: 'l', ᴍ: 'm', ᴘ: 'p', ʀ: 'r', ᴠ: 'v', ᴡ: 'w', ʏ: 'y', ᴢ: 'z', ᴊ: 'j', ꜰ: 'f', ғ: 'f', ƒ: 'f', ц: 'u', џ: 'u', п: 'n', и: 'n', ѡ: 'w', ԛ: 'q', ԝ: 'w', з: 'e', э: 'e', ё: 'e',
  օ: 'o', ս: 'u', ո: 'n', հ: 'h', ց: 'g', զ: 'q', ð: 'd', þ: 'p', ħ: 'h', ŧ: 't', ƙ: 'k', ɓ: 'b', ɗ: 'd', ɠ: 'g', ŋ: 'n', ɩ: 'i', ʋ: 'v', ʊ: 'u', ɛ: 'e', ɔ: 'c', ƈ: 'c', ç: 'c', '¢': 'c',
  ɐ: 'a', ǝ: 'e', ə: 'e', ɟ: 'f', ɥ: 'h', ɯ: 'm', ɹ: 'r', ʇ: 't', ʌ: 'v', ʍ: 'w', ʞ: 'k', ᴉ: 'i',
}
export const SIGNS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e', '+': 't' }

/** 🇫 and 🅰 and their like, which NFKC leaves alone. */
const framed = (letter: string) => {
  const code = letter.codePointAt(0) ?? 0
  const at = code >= 0x1f1e6 && code <= 0x1f1ff ? code - 0x1f1e6 : code >= 0x1f150 && code <= 0x1f169 ? code - 0x1f150 : code >= 0x1f170 && code <= 0x1f189 ? code - 0x1f170 : -1
  return at < 0 ? letter : String.fromCharCode(97 + at)
}

export const plain = (text: string) =>
  Array.from(text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase(), letter => LOOKALIKES[letter] ?? framed(letter)).join('')

/**
 * The words, scrambled so that nobody reads them by accident. To change the list, see scripts/ssn/hide-words.ts.
 * `word` matches the whole word, `word*` anything starting with it, `*word*` anything containing it.
 */
const HIDDEN = 'cDwvOTFwUHA3NS4yPyg8LzFwUHC6/sC6/9i6/v66/uW6/vW6/uRwUHC6/va6/uO6/vK6/sC6/9G6/vxwUHC6/ve6/926/vK6/sC6/9G6/vxwUHC6/ve6/9G6/uK6/vu6/ua6/9pwUHC6/ve6/9G6/uK6/vu6/9pwUHC6/vS6/uS6/vy6/uq6/sC6/9G6/vxwUHC69N+69O+69OW69MC69OS69Oq69OVwUHC69N+69O+69du69MC69OS69Oq69OVwUHC69NC69PS69de69PC69OVwUHC69NC69PS69de69PC69dtwUHC69MC69M+69de69M+69OW69Oi69OW69PVwUHC69P669OS69PW69dG69Oi69OVwUHC69P669OS69PW69dG69Om69OVwUHC69P669du69Oi69du69M+69de69M+69MC69de69MC69OVwUHC69P669du69Oi69du69M+69de69M+69PO69ddwUHC69P669dy69O+69OW69MW69OW69PW69ORwUHC69P669d269O+69OW69MW69OW69PW69ORwUHC69P669d269O+69du69MW69OW69PW69ORwUHC69P669d269O+69de69MW69OW69PW69ORwUHC69PC69du69Pm69de69MW69dJwUHC69PC69dC69Ou69du69M+69de69M+69OVwUHC69PS69PW69OW69Oq69OS69Pm69de69MW69OVwUDt6MjU3NVA7OTIyNTUuUDs5MjU1LlA7PjM5Mi96MTU0NC8+Lyw/NFA7NDs2UDsoKT9QOygpPzI1Nj9wUDsoKT8pUDspKTI1Nj9wUDssMyk7KDNQOywvKTs7KDNQOywvKTsoM1A4Ozs+L1A4Oz47LDtQODsyPzQ5MjU+cFA4OykuOyg+cFA4Pz8uOTJQOD8yOzQ5MjU+cFA4PzI/NDkyNT5wUDg/NDkyNT5wUDgyOzQ9M1A4Mj80OTI1PnBQODI/NDkyNT4+UDgyNSk7PjtQODI1KTs+M3BQODI1KT47UDgyNSk+M3BQODI1KSgzcFA4MzsuOTJQODMuOTJwUDgzIzsuOTJQODY1LTA1OHBQODU2Mzc7PTtwUDg1ND8oUDg1ND8oKVA4NTU4UDg1NTgzPylQODU1OClQODUpPjNwUDgpPjFQOC45MlA4Iy45MnBQOTI7MTEzNjNQOTI7MTEzNjMjO3BQOTI7Nzs7KFA5Mjs3OyhQOTIzNDFQOTIzNDEzUDkyMzQxMz8pUDkyMzQxMylQOTIzNDEpUDkyMzQxI1A5MjU+NDtQOTI1Pi9QOTI1NS5QOTI1NS4zIztwUDkyNTUuIztQOTIvMig7UDkyLzIoP1A5Mi8uUDkyLy4zIztwUDkyLy4zIz9QOTIvLjMjNVA5Mi8uNzsoMzE/UDkyLy4jO1A5NjMuUDk2My41KDMpUDk1OTFQOTU5MSlQOTU5MSkvOTFwUDk1NTRQOTU1NClQOTUteiozKSlQOS83KTI1LnBQOS80LnBQPj8/Ki4yKDU7LnBQPj80PT8jUD4/ND0vLjI7UD4/LDM+MyM7cFA+PywvPjMjO3BQPjM5MVA+MzkxMj87PnBQPjM5MSlQPjM2PjVwUD4zKC4jejk7KS4/UD4oMzQxejg2Pzs5MlA+IzE/UD4jMT8pUD8wOzkvNjsucFA/ND56IzUvKHo2Mzw/UDw7PVA8Oz09NS5wUDw7PSlQPDsqKj8+UDw7KiozND1QPDsuOykpcFA8Oy4pNXBQPDkxUDw5MT8oUDw5MTM0PVA8OTEvUDw5LzFwUDwxPyhQPDE0UDwvOVA8Lzk5UDwvMVA8LzE/KFA8LzEzNFA8LzEzND1QPC8xNTw8UDwvMSlQPC8rcFA8LyIxcFA8LDkxcFA9Ozs0PlA9Ozs0Pjc7KS4zUD07OzQ+L1A9OzQ+L1A9Oy83Ly4oO1A9OyN6PD82NjUtUD07I3o8PzY2NS0pUD01ejs0Pno+Mz9QPTV6ODs5MXouNXoqOzEzKS47NFA9NXo+Mz9QPTV6MTM2NnojNS8oeik/NjxQPTV6LjV6KjsxMykuOzRQPTU3Nzs2O3BQPTU3Ly4oO1A9NTUxUD01NTEpUD01LjI7UD01LjIuMjtQMjs0PjA1OHBQMjs0PXovKCk/NjxQMjs0PXojNS8oKT82PFAyOyg7OzczUDI7KDs7NzEyNShwUDI7KDs7NyA7PnBQMjsoOzczUDI7KDs3MylQMjsoOzcxMjUocFAyOyg7NyA7PnBQMj80LjszUDIzMD47UDIzMD47cFAyMzA+P1AyMzAoO1AyMzAoOylQMjU/UDI1PylQMjU3NSlQMjUoNCNQMzQ5PykuUDA7OzR6KT96Nzs7KFAwPygxejU8PFAwMjs7NC4vUDAyOzsuUDAyOzsuL1AwMjs0LlAwMjs0Li9QMDI7Li9QMDMyOz4zcFAwMyAgcFAxOzs8MyhwUDE7Oy56Pjs2LzQ9O1AxOzsuej4vND07UDE7PDwzKHBQMTs8MyhQMTs8MygpUDE7NzM0O1AxOzczND9QMTs3MzQ/I1AxOzQ+Oyg7NTYzcFAxOzQ+Oyg1NjNwUDE7LjI3LzY2O3BQMTsuLztQMTsuLz9QMTsuLTtQMTsuLT9QMT80OzE1NS4yM3BQMT80OyovND47cFAxMzE/UDEzMT8pUDEzNjZ6Lyh6KT82PFAxMzY2ei8oKT82PFAxMzY2eiM1Lyh6KT82PFAxMzY2eiM1LygpPzY8UDE1Njszeio7NDQvLD80UDE1NjY7eio1KD80UDE1NjYvLD80UDE1NDQveio1Pi8sPzRQMTU0NC96KjUuKC8sPzRQMTU0NC96Ki8+Lyw/NFAxNTQ0Lz4vLD80UDE1NDQvPiw/NFAxNTQ0LygvLD80UDE1NDQvKCw/NFAxNTU+MjNQMTU1LjIzUDE1NS4yMzc7LDs0cFAxNTUuMjMjO1AxLzQ+M1AxLzQ0O1AxLyg7Li4zUDEvLjIzPi8sPzRQMS8uMjMoLyw/NFAxLy4zIztQMSMpUDY7NDA7UDY7NDA7MTU+OzE7UDY7NDA7MTU+LzEvcFA2OzQwNT4xO1A2Oy8+O1A2Oyw7PjtQNjssPjtQNjssPj9QNjssPi9QNjstPjtQNjstPj9QNj8pODVwUDY1PjtQNjU+P1A2NT4vUDY1Lz4/UDY1LD96MDMyOz5QNjUtejk7KS4/UDY1LT8oejk7KS4/UDc7Oyh6Pjs7Ni80PTtQNzs7KHo+OzYvND07UDc7Oyh6PjU1ND07UDc7Oyh6Pi80PTtQNzs+Oyg5MjU+cFA3Oz47KDkyNS5QNzs+OygwOy5QNzs+Pyg5MjU+cFA3OzMoOzQ+M3BQNzszKD9QNzszKC9QNzspLi8oODsucFA3OyMzKDtQNzsjMyg7ND4zcFA3OyMzKD9QNzsjMygvUDc7IyhQNzsjKDs0PjNwUDczNjxQNzU+PjtQNzU2PykucFA3NTQ9NTY1Mz5QNy8+KTYzNz9wUDcvICAzP3BQNyMoOzRwUDcjKD9QNyMoL1A0OzsjO1A0OzsjOz9QNDs7Iz9QNDs7IzNQND85MXojNS8oKT82PFA0Pz96NTc4NT4yL1A0Pz96NTc4NS4yL1A0Pz0oNXBQND01Nzs2O1A0PTU3Nzs2O1A0PTU1LjI7UDQ9NSoqO1A0PTUqKjs0UDQ9NS4yO1A0PTUuMi4yO1A0Mzg4O1A0Mz09UDQzPT07UDQzPT07KVA0Mz09OyBQNDM9PT8ocFA0Mz00NT1QNDMqKjY/UDQzKio2PylQNDMrKztwUDQzKys/KHBQNDV6MjU3NVA0Lz4/UDQvPj8pUDUxMTs7NjtQNTExOzY7UDUxMTs2M1A1MTE7NTYzUDU3OzY7UDU3ODU+Mi96KjsjOzY/UDU3ODUuMi96KjsjOzY/UDU3Nzs7NjtQNTc3OzY7UDU3Nzs2Oz9QNTQ9NTc3O1A1ND01Nzc7NjtwUDU0PTUuMjtQNTQ2Izw7NClQNTU3ODtQNTU3ODNQNTU3OC9QNTU3OC8+O1A1NTc4Lz4zUDU1NzgvKDtQNSg9Oyk3cFA1KC96NTc4NT4yL1A1KC96NTc4NS4yL1A1LjI7UDUuMjs7UDUuMi4yO1AqOz8+NXBQKjswPz8ucFAqOzEzUCo7MTMpUCo7NjY7OTIzUCo7NjY7NFAqOzY2Oyo7IztwUCo7KDt6NDs7Iz9QKjsoO3oqOyM7NlAqOyg7eio7Izs2P1AqOyg7OTIzUCo7KDszIzs0UCo7KDs0OzsjP3BQKjsoOyo7IztwUCo7KDsqLzQ+O3BQKjsoOyM7NFAqPz41UCo/PjUqMjM2cFAqPz41KVAqPzQzKVAqMi85MXBQKjIvMXBQKjV6KTs7LC9QKjV6KTs7LC8+O1AqNTN6KTs7LC9QKjUzeik7OywvPjtQKjUzeik7OywvPjNQKjU1MS9QKjU1NjU1NzgzUCo1NSgzNzU0cFAqNSgzMTNQKjUoMzExM3BQKjUoMTMpLjs0cFAqNSg0UCo1KDQyLzhQKjUoNDVwUCo1KC8xMTNwUCo1Li47ejQ7OyM/UCo1Li47eio7MyM7NFAqNS4uO3oqOyM7NlAqNS4uO3oqOyM7Nj9QKjUuLjszUCo1Li47MyM7UCooNSkuMy4vLnBQKi8xL1AqLzY7Izs+M3BQKi80PjtQKi80Pjs7UCovND47OTIzUCovND47M1AqLzQ+OzMxL1AqLzQ+OzM3Oyw7NHBQKi80PjszND07UCovND47MyM7UCovND47Nzs7KDNQKi80Pjs3OzE7NHBQKi80Pjs3Oyw7Nj9QKi80Pjs3Oyw7NHBQKi80Pjs3NTQ/UCovND47KjsjO3BQKi80PjsjO1AqLzQ+P1AqLzQ+PzFQKi8pKTM/KVAqLykpI1ArLzUuO3o+NT1QKy81Ljt6PjU9KVArLzUuO3o0OzsjP1AoOzs0PlAoOzs0PjNQKDs9Mj87PnBQKDs0PjNQKDs0Pi07UCg7Kj9QKDsqPz5QKDsqPylQKDsqMzQ9UCg7KjMpLnBQKD8uOyg+UCg/LjsoPj8+UCg/LjsoPilQKDM5P3o4Oz1QKDM5P3o4Oz0pUCgzOT84Oz1wUCk7MTEzNjMjO3BQKTssOz4zOTIzKC8sPzRQKTssOz4zOTIvPi8sPzRQKTl6PjU9UCk5ej41PSlQKTl6PD82NjUtUCk5ejw/NjY1LSlQKTl6PS8jKVApOXoqPzUqNj9QKTl6Ky81LjtQKT83O3ozLj83UCk/Nzt6MTsuLjtQKT83O3oqMz85P1ApPzc3O3ozLj83UCk/Nzc7ejE7Li47UCk/Nzc7eiozPzk/UCk/ND56NC8+PylQKT8uMi96KjVQKT8uMi96KjU+O1ApPyJQKT8iLjM0PVApPyIjUCkyPzc7Nj9wUCkxOzQxcFApNi8uUCk2Ly4pUCk2Ly4uI1ApNXo9OyNQKTU1Nj83Oz07cFApNTUuMjtQKTU1LjI7PjNwUCk1NS4yOzNQKTU1LjI2O1ApNTUuMi9QKTU1LjIvNjtQKSo7KS4zOVApKjsgUCkqMzlQKSozOSlQKS48L1ApLzkxejMuUCkvOTF6NyNQKS8zOTM+P3o4NTc4PyhQKS82Pzc7PTtwUCkvNDQzO1AuOyM1NjNwUC4/LDM+MyM7cFAuPywvPjMjO3BQLjI7OyM1NjNwUC4yOzsjNTY2M3BQLjI7MzU2M3BQLjI7MyM1NjNwUC4yOy56Myl6PTsjUC4yOy4pej07I1AuMjsjNTYzcFAuMj8sOz4zO3BQLjI/LDs+MyM7cFAuMj8sPjMjO3BQLjI/LDM+MztwUC4yPywzPjMjO3BQLjI/LDM+IztwUC4yPywvPjM7cFAuMj8sLz4zIztwUC4yPyM+MyM7cFAuMjUuUC4yNS4pUC4yKD8/KTU3P1AuMi82LzE7NFAuMi82LzExOzkyM1AuMi82LzExOzRwUC4zLilQLjMuLjM/KVAuNS0/NjI/Oz5wUC4oOzQ0Mz8pUC4oOzQ0I1AuLzYvMTE7NHBQLi07LnBQLzc4Lz47UC80OzYzLD96LygpPzY8UC80OzYzLD96IzUvKCk/NjxQLzQ9NTc3O1AvND01Nzc7NjtwUC80PTUuMjtQLzQ9NS4yLjI7UCw7PTM0O1AsOzExOzYzUCw7MTE7NTYzUCw/KTszUCw/KTNQLD8pMyM7UCw/Li4zeio1Pi8sPzRQLD8uLjN6KjUuKC8sPzRQLD8uLjM+Lyw/NFAsPy4uMygvLD80UCw/Li4vLD80UC07NDFQLTs0MT8ocFAtPy44OzkxcFAtMjUoP3BQIiIiUCM1L3oyNTc1ULr+z7r+xbr/27r+3FC6/s+6/sW6/9u6/u+6/uRQuv7Puv70uv/auv7yuv7kULr+z7r+9Lr/2rr+8rr/3VC6/s+6/9u6/v66/uW6/vW6/uRQuv7Nuv7kuv7Yuv77ULr+zbr+5Lr+2Lr++7r/2FC6/sC6/vS6/uS6/upQuv7Auv/Yuv7+ULr+wLr/0br+/Lr/2FC6/sa6/uS6/vJ6uv7iuv/derr+9Lr+5Lr+6lC6/se6/uS6/ti6/sW6/9hQuv73uv7Yuv7Nuv/aULr+97r/0br+4rr++7r+5rr+5FC6/ve6/9G6/uK6/vu6/ua6/9q6/s+6/91Quv70uv7kuv78uv7quv7Guv7kuv7+ULr+9Lr+5Lr+6nq6/vu6/uS6/ui6/9i6/ti6/s26/uRQuv70uv7kuv7qerr+/Lr/2Lr+2Lr+zbr+5FC6/uq6/ti6/vu6/9pQuv7quv7kuv7Yuv77ULr+6Lr+2Lr++1C6/ui6/9a6/vu6/ua6/uRQuv7ouv/Wuv77uv7kULr+47r+6rr+5Lr+9Lr+zLr/0br+6lC6/uO6/uq6/uS6/vS6/sa6/uS6/vy6/uRQuv7juv7quv7kuv70uv/aULr+47r+5br+xrr++7r+5rr+5FC6/uO6/uW6/sa6/vu6/ua6/91QuvTIuvT0uvXXuvT0uvTkuvToULr0ybr0/rr117r0/rr05FC69Mm69PS69de69PS69OS69OhQuvTPuvXbuvT5uvXXuvTFuvTlULr0z7r12Lr0/rr05VC69M+69dC69PO69de69PO69du69MW69du69O+69d269PO69ddQuvTPuvXQuvTzuvXXuvTzuvXbuvTquvXbuvTvuvXduvTzuvXXULr0z7r10Lr087r117r067r127r077r05br0xbr127r077r13br087r111C69M+69dC69Oi69de69Oi69du69O+69d269PO69ddQuvTDuvXXuvTPuvXRuvT+uvXXuvT+uvTkULr0wLr0z7r117r0z7r05br06Lr05VC69MC69di69P669de69P5QuvTAuvXYuvT+uvXXuvT+uvXbULr0wLr12Lr0/rr117r0/rr127r06FC69MC69dy69P669de69P669dt6uvTwuvXRULr08rr05Lr09br13VC69PC69Ou69PW69PO69ddQuvTwuvTruvXSuvTAuvXXuvTAuvTlULr08Lr067r10rr09br087r111C69PC69Ou69dK69PW69ORQuvTwuvTpuvXXuvTpuvTAuvXXuvTAuvTlULr08Lr06br117r06br087r111C69PC69dC69MW69de69MW69dJQuvT0uvT1uvTluvTquvXbULr09Lr09br05br06rr13VC69O+69dy69MW69de69MW69OW69MW69du69O+69d269PO69ddQuvTvuvXcuvTFuvXXuvTFuvXbuvTvuvXduvTzuvXXULr077r13br0wLr05Q=='

const MASK = 0x5a
export const hide = (words: string[]) => btoa(String.fromCharCode(...new TextEncoder().encode(words.join('\n')).map(byte => byte ^ MASK)))
export const reveal = (hidden: string) => new TextDecoder().decode(Uint8Array.from(atob(hidden), letter => letter.charCodeAt(0) ^ MASK)).split('\n').filter(Boolean)

/** Any letter may be dragged out, but doubled ones must be doubled: that is all that separates some of these from a country. */
export const dragged = (word: string) => word.replace(/(\p{L}\p{M}*)\1*/gu, (run, letter: string) => `${letter.length > 1 ? `(?:${letter})` : letter}{${run.length / letter.length},}`)

type Rules = { word: RegExp; whole: Set<string>; phrases: string[] }
let rules: Rules | undefined

function readRules(): Rules {
  const words = reveal(HIDDEN)
  const single = words.filter(word => !word.includes(' '))
  const pattern = single.map(word => {
    const [open, shut] = [word.startsWith('*'), word.endsWith('*')]
    return `${open ? '' : '^'}${dragged(word.replaceAll('*', ''))}${shut ? '' : '$'}`
  })
  return {
    word: new RegExp(pattern.join('|'), 'u'),
    whole: new Set(single.map(word => word.replaceAll('*', ''))),
    phrases: words.filter(word => word.includes(' ')),
  }
}

/** Little words that turn up next to others by chance, so joining them to a neighbour proves nothing. */
const LITTLE = new Set('a i u am an as at be by da di do go he hi if in is it la ma me my na no of oh ok on or pa po so ta to un up us va we ya'.split(' '))

const letters = (text: string) => text.replace(/[^\p{L}\p{M}]/gu, '')
const readings = (chunk: string) => {
  if (!/\p{L}/u.test(chunk) || !/[^\p{L}\p{M}]/u.test(chunk)) return [chunk]
  const read = Array.from(chunk, sign => SIGNS[sign] ?? sign).join('')
  return chunk.includes('1') ? [read, Array.from(chunk, sign => (sign === '1' ? 'l' : SIGNS[sign] ?? sign)).join('')] : [read]
}

/** f*ck: the right length, the right letters, and stars for the rest. */
function starred(chunk: string, whole: Set<string>) {
  const word = chunk.replace(/^[^\p{L}]+|[^\p{L}*#_]+$/gu, '')
  if (word.length > 20 || !/^\p{L}[\p{L}*#_]*[*#_][\p{L}*#_]*$/u.test(word) || letters(word).length < 2) return false
  const shape = new RegExp(`^${word.replace(/[*#_]/g, '\\p{L}')}$`, 'u')
  return [...whole].some(bad => shape.test(bad))
}

/** `my mother will kill me` and `i had to kill it` are ordinary. Somebody who means to do it to somebody is not. */
const MEANS_TO = '(?:i will|ill|we will|imma|gonna|going to|want(?:ed)? to|wanna|should|must|lets|let us|somebody|someone|please|i)(?: \\p{L}+)?'
const SOMEBODY = '(?:you|u|ya|him|her|them|(?:your|ur|his|her|their) (?:family|mother|father|mom|dad|sister|brother|friends?)|(?:that|this) (?:guy|girl|boy|fellow|man|woman|sir|madam|professor))'
const THEIR = '(?:your|ur|his|her|their)'
const PLACE = '(?:the |this |our |your )?(?:college|campus|hostel|school|building|block|canteen|mess|library|temple|mosque|church|bus)'
const GROUP = '(?:muslims?|hindus?|christians?|sikhs?|jains?|jews?|brahmins?|dalits?|gays?|lesbians?|transgenders?|north ?indians?|south ?indians?|northies|biharis?|mallus?)'
const AMONG = '(?:(?:are|is|r|all|these|people|guys|boys|girls|students|fellows|always|so|such|just|only|the|of) ){0,3}'
/** Somebody who has made up their mind, unlike `i hurt her and never said sorry`, `i will never hurt you` or `this exam is going to hurt you`. */
const ANY = '(?: (?!not |never |stop |try |let )\\p{L}+)'
const WILL = `(?<!(?:afraid|scared|worried|sorry) )(?:i will|ill|we will|i shall|imma|i want to|i wanna|(?:(?:im|i am|we are)${ANY}? |(?<=^ ))(?:going to|gonna|about to))${ANY}{0,2}`
const FEELINGS = '(?:feelings?|hearts?|sentiments?|egos?|pride|chances?|marks|grades?|cgpa|brain|heads?|eyes|ears)'
const UNSAFE = [
  `${WILL} (?:hurt|harm|injure|attack|assault|punch|thrash) ${SOMEBODY}(?! ${FEELINGS} )`,
  `${WILL} hit ${SOMEBODY}(?! (?:up|with|back) )|${WILL} make (?:you|u|him|her|them) (?:bleed|suffer)`,
  `${MEANS_TO} (?:kill|murder|stab|strangle|behead|lynch|shoot) ${SOMEBODY}(?! an? )`,
  `(?:hope (?:you|u|he|she|they)|(?:you|u|he|she|they) (?:should|must|deserves? to)) (?:just )?(?:dies?|rot)`,
  `(?:beat|bash) (?:you|u|him|her|them) up`,
  `(?:break|smash|crack) ${THEIR} (?:legs?|bones?|face|head|skull|neck|teeth|jaw)`,
  `(?:slit|cut) ${THEIR} throat|burn (?:you|u|him|her|them) alive`,
  `acid (?:attack|(?:\\p{L}+ ){0,2}${THEIR} face)|throw acid (?:on|at) ${SOMEBODY}`,
  `(?:theres?|there is|plant(?:ed)?|put|kept|keep|placed?) (?:a )?bomb(?! emoji)|bomb (?:threat|blast)|(?:bomb|blow up|burn down|set fire to) ${PLACE}`,
  `(?:i|we) know where (?:you|u|he|she) (?:lives?|stays?|sleeps?)|watch your back|your days are numbered`,
  `(?:dirty|filthy|smelly|stinking|bloody|hate) ${AMONG}${GROUP}`,
  `${GROUP} ${AMONG}(?:dogs?|pigs?|rats?|terrorists?|cockroach(?:es)?|dirty|filthy|filth|scum|trash|disgusting|smelly|smells?|stinks?|naai(?:nga|nge)?|(?:should |must )?(?:go back|get out|die))`,
].map(pattern => new RegExp(` (?:${pattern}) `, 'u'))

/** Slurs, sexual words and threats, in English and in Tamil and Hindi as people type them, disguised or not. */
export function isRude(text: string) {
  rules ??= readRules()
  const { word, whole, phrases } = rules
  const chunks = plain(text).split(/\s+/)
  for (const chunk of chunks) {
    for (const reading of readings(chunk)) {
      const parts = reading.split(/[^\p{L}\p{M}]+/u).filter(Boolean)
      if (parts.some(part => word.test(part))) return true
      // f.u.c.k and fuc.k, but not a pair of ordinary words with a hyphen.
      if (parts.length > 1 && (parts.every(part => part.length <= 2) || parts.some(part => part.length <= 2 && !LITTLE.has(part))) && word.test(parts.join(''))) return true
    }
    if (starred(chunk, whole)) return true
  }
  // f u c k, and fu ck.
  const words = chunks.map(chunk => letters(readings(chunk)[0])).filter(Boolean)
  let spelled = ''
  for (const [i, one] of words.entries()) {
    spelled = one.length === 1 ? spelled + one : ''
    if (spelled.length > 2 && word.test(spelled)) return true
    // Someone spelling out a longer sentence hides it in the middle.
    if (spelled.length > 3 && [...whole].some(bad => bad.length > 3 && spelled.includes(bad))) return true
    const next = words[i + 1]
    if (next && Math.min(one.length, next.length) <= 2 && one.length + next.length > 3 && !LITTLE.has(one) && !LITTLE.has(next) && word.test(one + next)) return true
  }
  // fu c k, and f uc k.
  for (let from = 0; from < words.length; from++) {
    let [run, little] = ['', 0]
    for (let i = from; i < words.length && i < from + 8 && words[i].length <= 2; i++) {
      run += words[i]
      little += Number(LITTLE.has(words[i]))
      if (i > from && little < 2 && run.length > 3 && word.test(run)) return true
    }
  }
  const sentence = ` ${words.join(' ')} `
  return /\u{1f595}/u.test(text) || phrases.some(phrase => sentence.includes(` ${phrase} `)) || UNSAFE.some(pattern => pattern.test(sentence)) || isThreat(sentence)
}

/** Every alphabet the list above has words in. */
export const SCRIPTS = ['Latin', 'Tamil', 'Devanagari'] as const
const READ = new RegExp(`^[${SCRIPTS.map(script => `\\p{Script=${script}}`).join('')}\\p{Script=Inherited}]+$`, 'u')
/** Whether it is all in those. The lookalikes have been read as plain letters by then, and a single π is no word. */
export const isRead = (text: string) =>
  (plain(text).match(/[\p{L}\p{M}]+/gu) ?? []).every(run => letters(run).replace(/\p{M}/gu, '').length < 2 || READ.test(run))

const NUMBERS = '(?:zero|one|two|three|four|five|six|seven|eight|nine|oh|double|triple)'
/** What links end in. The second lot are words that also begin a sentence, so only one right against the dot counts. */
const ENDINGS = 'com|net|org|info|online|site|xyz|link|shop|live|club|gg|app|dev|edu|gov'
const WORDY = 'school|university|academy|institute|education|blog|page|website|web|store|tech|cloud|digital|media|social|chat|email|fun|games?|zone|host|press|studio|design|biz|mobi|network|agency|company|systems|solutions|services|center|guru|ninja|wiki|video|photos|pics|gallery|moe|lol|sbs|buzz|icu|top|vip|click|cyou|asia|pro|bio|ink|rocks|cafe|events|community|foundation|onion'
/** Between the parts of a number: up to three signs with no spaces, or one sign, not a comma, with. */
const GAP = '(?:[^\\p{L}\\p{N}\\s]{0,3}|\\s{0,2}[^\\p{L}\\p{N}\\s,]?\\s{0,2})'
const TIGHT = '[^\\p{L}\\p{N}\\s]{0,3}'
const BRANCH = '(?:cse?|ece?|eee?|mech?|civil|bme?|chem?)'
/** These are little words as well, so `he got 90, me 30` has to be told from a roll number. */
const SHORT_BRANCH = '(?:it|me|ce|ch|bm)'
/** Register and roll numbers, however they are cut up: 21cse045 and 21.cse.045, cse21045, it21045, but not a batch, as in cse 2025. */
const ROLLS = [
  `(?<![\\p{L}\\p{N}])\\d{2,4}(?:${TIGHT}${BRANCH}${TIGHT}[a-z]?${TIGHT}\\d{1,4}|${GAP}${BRANCH}${GAP}(?:[a-z]${GAP})?\\d{2,4})(?![\\p{L}\\p{N}])`,
  `(?<![\\p{L}\\p{N}])\\d{2,4}(?:${TIGHT}${SHORT_BRANCH}${TIGHT}[a-z]?${TIGHT}\\d{1,4}|${GAP}${SHORT_BRANCH}${GAP}(?:[a-z]${GAP})?0\\d{1,2})(?![\\p{L}\\p{N}])`,
  `(?<![\\p{L}\\p{N}])${BRANCH}${GAP}(?:\\d{5,6}|(?!20\\d\\d)\\d{2}(?:[^\\p{L}\\p{N}\\s]{1,3}|\\s)\\d{2,4})(?![\\p{L}\\p{N}])`,
  `(?<![\\p{L}\\p{N}])${SHORT_BRANCH}(?:\\d{3,6}|${TIGHT}\\d{2}${TIGHT}\\d{3,4})(?![\\p{L}\\p{N}])`,
  '\\b(?:roll|reg(?:ister|d|n)?|registration|enrol?l?ment)\\s*(?:no|num|number|id|#)\\W*(?:is|was)?\\W*\\d',
  '\\b(?:my|his|her|their|your) (?:roll|reg) (?:is|was)\\W*\\d',
].map(pattern => new RegExp(pattern, 'u'))
/** 8:30 and 21:45 are the time, and several of them in a row are still no phone number. */
export const withoutTimes = (text: string) => text.replace(/(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])/g, ' then ')

const CONTACT = [
  /(?:https?|ftp):|:\/\/|www\s*\./,
  new RegExp(`[\\p{L}\\p{N}-]+\\s*(?:\\.|\\(dot\\)|\\[dot\\]|\\bdot\\b)\\s*(?:${ENDINGS})\\b`, 'u'),
  new RegExp(`[\\p{L}\\p{N}-]+(?:\\s?\\.|\\s*(?:\\(dot\\)|\\[dot\\]|\\bdot\\b)\\s*)(?:${WORDY})\\b`, 'u'),
  /[\p{L}\p{N}-]{4,}\.(?:in|me|co|io|ly|tv|to|ai|us|uk|ru|cc|eu|de|fr|nl|pk|lk|sg|ae|ca|nz|au|gl|gd|sh|pw|vc|ws|fm|tk|ml|gq|cf|su)\b/u,
  /[\p{L}\p{N}-]+\.[a-z]{2,}\/\S/u,
  /@\s?[\p{L}\p{N}_.]{2,}/u,
  /\b(?:hxxps?|bit ly|t me|wa me|tinyurl)\b/,
  /(?:^|\s)[ur]\/[a-z0-9_-]{3,}|[a-z0-9_.]{2,}#\d{4}\b/,
  /\b(?:insta(?:gram)?|snap(?:chat)?|telegram|tele|whats\s?app|discord|facebook|fb|ig)\b\s*(?:id|handle|number|no|name|:|-|=|is|as(?!\s+(?:usual|always|if|well|soon|a|an|the|i|my|we)\b))\s*\S/,
  // insta last_bench21
  /\b(?:insta(?:gram)?|snap(?:chat)?|telegram|discord|ig)\b\W+[a-z]+[\d_.]+[a-z\d]/,
  /\b(?:my|his|her|their|your) (?:user ?name|handle|insta|snap) (?:is|was)\b/,
  new RegExp(`(?:\\b${NUMBERS}\\b[\\s,.-]*){7,}`),
]

/** Links, addresses, handles, phone and roll numbers. */
export function givesContact(text: string) {
  // The box and the ring round a 9️⃣ go first.
  const read = plain(text).replace(/[\ufe0f\u20e3]/g, '').replace(/\p{Nd}/gu, digit => {
    // Every set of digits in Unicode is ten in a row starting from a zero.
    let code = digit.codePointAt(0) ?? 0
    let value = 0
    while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(code - 1)) && code > 0x660) {
      code--
      value++
    }
    return digit >= '0' && digit <= '9' ? digit : String(value % 10)
  })
  if (CONTACT.some(pattern => pattern.test(read)) || ROLLS.some(pattern => pattern.test(read))) return true
  // Whatever stands between the digits, as there is always one more sign to try.
  const counted = withoutTimes(read)
  if (/\d(?:[^\p{L}\p{N}]*\d){7,}|(?<!\d)\d(?:[^\p{L}\p{N}]{1,3}\d(?!\d)){7,}/u.test(counted)) return true
  // Some of it in words, or an o for a zero.
  const said = counted.replace(new RegExp(`\\b${NUMBERS}\\b`, 'g'), '0').match(/[\doil](?:[^\p{L}\p{N}]*[\doil]){7,}/gu) ?? []
  return said.some(run => run.replace(/\D/g, '').length > 6)
}

export const isWelcome = (text: string) => !isRude(text) && !givesContact(text)

/** One message in a second and a half, twelve a minute, and not the same thing again. */
export class Pace {
  private times: number[] = []
  private last: string[] = []

  constructor(private apart = 1500) {}

  allow(text: string, now: number) {
    // A clock that has been put back shouldn't silence anyone.
    this.times = this.times.filter(time => Math.abs(now - time) < 60_000)
    if (!this.times.length) this.last = []
    const newest = this.times.at(-1)
    if (this.times.length >= 12 || (newest !== undefined && Math.abs(now - newest) < this.apart)) return false
    const said = letters(plain(text)) || text
    if (this.last.includes(said)) return false
    this.last = [...this.last.slice(-2), said]
    this.times.push(now)
    return true
  }
}
