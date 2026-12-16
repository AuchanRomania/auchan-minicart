// Checkout never adds a product to a cart line that has a deposit (a required
// assembly option): every add request for such a product makes a new line with
// a deposit of its own. A request that is sent twice therefore leaves the same
// product on two lines. This module finds those lines and says how to put them
// back on one line.
//
// Lines are joined only when they differ in nothing but quantity. Lines that
// Checkout keeps apart on purpose, for a promotion that applies to some units
// for example, differ in price or in promotion and are left alone. So are
// gifts: a promotion adds those, not a request of the page.

export interface LineUpdate {
  uniqueId: string
  quantity: number
}

export interface SameProductLines {
  skuId: string
  lines: LineUpdate[]
}

interface CartLine {
  id: string
  uniqueId: string
  quantity: number
  seller?: string | null
  parentItemIndex?: number | null
  price?: number | null
  listPrice?: number | null
  sellingPrice?: number | null
  manualPrice?: number | null
  isGift?: boolean | null
  availability?: string | null
  priceTags?: Array<{ identifier?: string | null; name?: string | null }> | null
  attachments?: unknown[] | null
  bundleItems?: Array<{ id?: string | null }> | null
}

interface Cart {
  value: number
  messages?: {
    generalMessages?: Array<{ code?: string | null }> | null
  } | null
}

function childrenByParent(items: CartLine[]) {
  const children = new Map<number, CartLine[]>()

  items.forEach(item => {
    if (item.parentItemIndex == null) return

    children.set(item.parentItemIndex, [
      ...(children.get(item.parentItemIndex) ?? []),
      item,
    ])
  })

  return children
}

// The order that sort uses when it gets no function to compare with
function byText(a: unknown, b: unknown) {
  const textA = String(a)
  const textB = String(b)

  if (textA === textB) return 0

  return textA < textB ? -1 : 1
}

// Everything that has to be equal for two lines to be joined. Nothing is
// returned for a line that must stay as it is.
function lineKey(
  line: CartLine,
  index: number,
  items: CartLine[],
  children: Map<number, CartLine[]>
) {
  const deposits = children.get(index) ?? []
  const nestedOptions = deposits.some(deposit =>
    children.has(items.indexOf(deposit))
  )

  if (
    line.parentItemIndex != null ||
    !deposits.length ||
    nestedOptions ||
    line.isGift ||
    line.availability !== 'available'
  ) {
    return undefined
  }

  return JSON.stringify([
    line.id,
    line.seller,
    line.price,
    line.listPrice,
    line.sellingPrice,
    line.manualPrice,
    // The value of a promotion grows with the quantity of the line, so only
    // the promotion itself is compared
    (line.priceTags ?? []).map(tag => tag.identifier ?? tag.name).sort(byText),
    line.attachments ?? [],
    (line.bundleItems ?? []).map(service => service.id).sort(byText),
    deposits
      .map(deposit => [deposit.id, deposit.quantity / line.quantity])
      .sort(byText),
  ])
}

// For every product that is on more than one line: the first line with the
// quantity of all of them, and the other lines with quantity 0, which removes
// them together with their deposits.
export function sameProductLines(items: CartLine[]): SameProductLines[] {
  const children = childrenByParent(items)
  const sameLines = new Map<string, CartLine[]>()

  items.forEach((item, index) => {
    const key = lineKey(item, index, items, children)

    if (key === undefined) return

    sameLines.set(key, [...(sameLines.get(key) ?? []), item])
  })

  const result: SameProductLines[] = []

  sameLines.forEach(([first, ...others]) => {
    if (!others.length) return

    // The update names a line by its uniqueId. Checkout can give the same one
    // to two lines, and then the update cannot tell them apart.
    const uniqueIds = new Set([first, ...others].map(line => line.uniqueId))

    if (uniqueIds.size <= others.length) return

    const quantity = others.reduce(
      (sum, line) => sum + line.quantity,
      first.quantity
    )

    result.push({
      skuId: first.id,
      lines: [
        { uniqueId: first.uniqueId, quantity },
        ...others.map(line => ({ uniqueId: line.uniqueId, quantity: 0 })),
      ],
    })
  })

  return result
}

// On one page a product is joined twice at most. If its lines come back, or
// the update fails every time, the page stops there and does not send the same
// update again on every change of the cart.
const MAX_UPDATES = 2
const updates = new Map<string, number>()

// The lines to send to Checkout now, in one update. Every call counts as an
// update for the products it returns.
export function linesToJoin(items: CartLine[]): LineUpdate[] {
  return sameProductLines(items)
    .filter(({ skuId }) => {
      const sent = updates.get(skuId) ?? 0

      updates.set(skuId, sent + 1)

      return sent < MAX_UPDATES
    })
    .reduce<LineUpdate[]>((all, { lines }) => all.concat(lines), [])
}

// The lines of the cart as Checkout returns them after that update. The page
// shows them as soon as the update is sent. Until Checkout answers, every other
// change of the cart starts from the lines the page shows, by their place in
// the cart and with the quantity they have there: with the lines still apart,
// it would reach the wrong line or set the wrong quantity.
export function linesAfterJoining<Line extends CartLine>(
  items: Line[],
  update: LineUpdate[]
): Line[] {
  const quantities = new Map(
    update.map(({ uniqueId, quantity }) => [uniqueId, quantity] as const)
  )

  const quantityAfter = (line: Line) =>
    quantities.get(line.uniqueId) ?? line.quantity

  const parentOf = (line: Line) =>
    line.parentItemIndex == null ? undefined : items[line.parentItemIndex]

  const stays = (line: Line): boolean => {
    const parent = parentOf(line)

    return parent ? stays(parent) : quantityAfter(line) > 0
  }

  const after = items.filter(stays)

  return after.map(line => {
    const parent = parentOf(line)

    if (!parent) {
      return quantities.has(line.uniqueId)
        ? { ...line, quantity: quantityAfter(line) }
        : line
    }

    // A deposit keeps the quantity it has for each unit of its product
    const quantity = (line.quantity * quantityAfter(parent)) / parent.quantity
    const parentItemIndex = after.indexOf(parent)

    return quantity === line.quantity &&
      parentItemIndex === line.parentItemIndex
      ? line
      : { ...line, quantity, parentItemIndex }
  })
}

// Checkout answers the update that joins the lines with the notice that the
// shipping price changed, and the storefront shows every notice to the shopper.
// With the same total as before, that notice tells the shopper about a change
// that cannot be seen anywhere, so it does not have to be shown.
export function saysOnlyThatShippingChanged(before: Cart, after: Cart) {
  const notices = after.messages?.generalMessages ?? []

  return (
    after.value === before.value &&
    notices.length > 0 &&
    notices.every(({ code }) => code === 'changedFreightPrice')
  )
}
