import {
  linesAfterJoining,
  sameProductLines,
  saysOnlyThatShippingChanged,
} from '../modules/sameProductLines'

// linesToJoin counts its calls for the life of the page, so every case loads
// its own copy of the module
const onNewPage = () => {
  jest.resetModules()

  // eslint-disable-next-line global-require, @typescript-eslint/no-require-imports
  return require('../modules/sameProductLines')
    .linesToJoin as typeof import('../modules/sameProductLines').linesToJoin
}

// Cart lines as the storefront receives them. The product is a pack of
// bottles, the deposit is its required assembly option: Checkout adds it as a
// line of its own that points to the product line.
const product = (uniqueId: string, quantity: number, changes = {}) => ({
  id: '826097',
  seller: '1',
  uniqueId,
  quantity,
  parentItemIndex: null,
  parentAssemblyBinding: null,
  price: 1975,
  listPrice: 1975,
  sellingPrice: 1545,
  manualPrice: null,
  isGift: false,
  availability: 'available',
  priceTags: [
    {
      identifier: '95345d42',
      name: 'discount@price-95345d42',
      value: -430 * quantity,
    },
  ],
  attachments: [],
  bundleItems: [],
  ...changes,
})

const deposit = (
  uniqueId: string,
  parentItemIndex: number,
  quantity: number,
  changes = {}
) => ({
  id: '33500007',
  seller: '1',
  uniqueId,
  quantity,
  parentItemIndex,
  parentAssemblyBinding:
    'vtex.assembly-option.GARANTIE PLASTIC X6_GARANTIE PLASTIC X6',
  price: 300,
  listPrice: 300,
  sellingPrice: 300,
  manualPrice: null,
  isGift: false,
  availability: 'available',
  priceTags: [],
  attachments: [],
  bundleItems: [],
  ...changes,
})

describe('sameProductLines', () => {
  it('sums two lines of one product on the first line', () => {
    const items = [
      product('A', 1),
      product('B', 1),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([
      {
        skuId: '826097',
        lines: [
          { uniqueId: 'A', quantity: 2 },
          { uniqueId: 'B', quantity: 0 },
        ],
      },
    ])
  })

  it('sums every further line of the product on the first line', () => {
    const items = [
      product('A', 7),
      deposit('a', 0, 7),
      product('B', 1),
      deposit('b', 2, 1),
      product('C', 1),
      deposit('c', 4, 1),
    ]

    expect(sameProductLines(items)).toEqual([
      {
        skuId: '826097',
        lines: [
          { uniqueId: 'A', quantity: 9 },
          { uniqueId: 'B', quantity: 0 },
          { uniqueId: 'C', quantity: 0 },
        ],
      },
    ])
  })

  it('keeps the line that comes first in the cart', () => {
    const items = [
      product('OTHER', 1, { id: '454623' }),
      product('B', 1),
      product('A', 2),
      deposit('other', 0, 1),
      deposit('b', 1, 1),
      deposit('a', 2, 2),
    ]

    expect(sameProductLines(items)).toEqual([
      {
        skuId: '826097',
        lines: [
          { uniqueId: 'B', quantity: 3 },
          { uniqueId: 'A', quantity: 0 },
        ],
      },
    ])
  })

  it('returns one entry for each product that is on more than one line', () => {
    const items = [
      product('A', 1),
      product('X', 2, { id: '454623' }),
      product('B', 1),
      product('Y', 1, { id: '454623' }),
      deposit('a', 0, 1),
      deposit('x', 1, 2),
      deposit('b', 2, 1),
      deposit('y', 3, 1),
    ]

    expect(sameProductLines(items)).toEqual([
      {
        skuId: '826097',
        lines: [
          { uniqueId: 'A', quantity: 2 },
          { uniqueId: 'B', quantity: 0 },
        ],
      },
      {
        skuId: '454623',
        lines: [
          { uniqueId: 'X', quantity: 3 },
          { uniqueId: 'Y', quantity: 0 },
        ],
      },
    ])
  })

  it('returns nothing for a cart with one line for each product', () => {
    const items = [
      product('A', 2),
      product('X', 1, { id: '454623' }),
      deposit('a', 0, 2),
      deposit('x', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('returns nothing for an empty cart', () => {
    expect(sameProductLines([])).toEqual([])
  })

  it('sums lines that have the same promotion and different quantities', () => {
    // The discount on a line grows with its quantity, the promotion is the same
    const items = [
      product('A', 2),
      product('B', 1),
      deposit('a', 0, 2),
      deposit('b', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([
      {
        skuId: '826097',
        lines: [
          { uniqueId: 'A', quantity: 3 },
          { uniqueId: 'B', quantity: 0 },
        ],
      },
    ])
  })

  it('leaves lines without a deposit alone', () => {
    // Checkout keeps these apart for a reason of its own, a promotion for each
    // unit for example
    const items = [product('A', 1), product('B', 1)]

    expect(sameProductLines(items)).toEqual([])
  })

  it.each([
    ['seller', { seller: 'auchanfranciza' }],
    ['price', { price: 2100 }],
    ['list price', { listPrice: 2100 }],
    ['selling price', { sellingPrice: 1975 }],
    ['manual price', { manualPrice: 1545 }],
    ['being a gift', { isGift: true }],
    [
      'promotion',
      {
        priceTags: [
          {
            identifier: '0c1f6a77',
            name: 'discount@price-0c1f6a77',
            value: -430,
          },
        ],
      },
    ],
    ['having a promotion', { priceTags: [] }],
    [
      'attachment',
      { attachments: [{ name: 'Mesaj', content: { text: 'La multi ani' } }] },
    ],
    ['service', { bundleItems: [{ id: '9001', name: 'Garantie extinsa' }] }],
  ])('leaves lines that differ in %s alone', (_difference, changes) => {
    const items = [
      product('A', 1),
      product('B', 1, changes),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves lines with different deposits alone', () => {
    const items = [
      product('A', 1),
      product('B', 1),
      deposit('a', 0, 1),
      deposit('b', 1, 1, { id: '33500008' }),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves lines alone when one of them has a second deposit', () => {
    const items = [
      product('A', 1),
      product('B', 1),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
      deposit('b2', 1, 1, { id: '33500008' }),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves lines alone while a deposit has another quantity than its product', () => {
    const items = [
      product('A', 1),
      product('B', 1),
      deposit('a', 0, 1),
      deposit('b', 1, 2),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves lines alone when a deposit has an option of its own', () => {
    const items = [
      product('A', 1),
      product('B', 1),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
      deposit('nested', 3, 1, { id: '33500009' }),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves a product that is not available alone', () => {
    const items = [
      product('A', 1, { availability: 'withoutStock' }),
      product('B', 1, { availability: 'withoutStock' }),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves the line that is available alone when the other one is not', () => {
    const items = [
      product('A', 1),
      product('B', 1, { availability: 'cannotBeDelivered' }),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves gifts alone', () => {
    // A request that is sent twice does not make a gift line: these come from
    // a promotion
    const items = [
      product('A', 1, { isGift: true }),
      product('B', 1, { isGift: true }),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves lines alone that have the same uniqueId', () => {
    // The update names a line by its uniqueId, so the sum and the 0 would both
    // go to the first of them
    const items = [
      product('A', 1),
      product('A', 2),
      deposit('a', 0, 1),
      deposit('b', 1, 2),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  it('leaves an option alone that has an option of its own', () => {
    // Two different products with the same option, which has an option too
    const items = [
      product('A', 1),
      product('B', 1, { id: '454623' }),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
      deposit('aa', 2, 1, { id: '33500099' }),
      deposit('bb', 3, 1, { id: '33500099' }),
    ]

    expect(sameProductLines(items)).toEqual([])
  })

  describe('with promotions that have no identifier', () => {
    const lines = (first: string, second: string) => [
      product('A', 1, { priceTags: [{ identifier: null, name: first }] }),
      product('B', 1, { priceTags: [{ identifier: null, name: second }] }),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    it('sums lines whose promotions have the same name', () => {
      expect(
        sameProductLines(lines('DISCOUNT@MANUAL', 'DISCOUNT@MANUAL'))
      ).toHaveLength(1)
    })

    it('leaves lines alone whose promotions have different names', () => {
      expect(
        sameProductLines(lines('DISCOUNT@MANUAL', 'DISCOUNT@MARKETPLACE'))
      ).toEqual([])
    })
  })

  it('sums the lines that are the same and leaves the one that differs alone', () => {
    const items = [
      product('A', 1),
      product('GIFT', 1, { isGift: true, sellingPrice: 0, priceTags: [] }),
      product('B', 2),
      deposit('a', 0, 1),
      deposit('gift', 1, 1),
      deposit('b', 2, 2),
    ]

    expect(sameProductLines(items)).toEqual([
      {
        skuId: '826097',
        lines: [
          { uniqueId: 'A', quantity: 3 },
          { uniqueId: 'B', quantity: 0 },
        ],
      },
    ])
  })
})

describe('linesToJoin', () => {
  const twoLines = (skuId: string) => [
    product(`${skuId}-A`, 1, { id: skuId }),
    product(`${skuId}-B`, 1, { id: skuId }),
    deposit(`${skuId}-a`, 0, 1),
    deposit(`${skuId}-b`, 1, 1),
  ]

  it('lists the lines of every product in one update', () => {
    const linesToJoin = onNewPage()
    const items = [
      product('A', 1),
      product('X', 2, { id: '454623' }),
      product('B', 1),
      product('Y', 1, { id: '454623' }),
      deposit('a', 0, 1),
      deposit('x', 1, 2),
      deposit('b', 2, 1),
      deposit('y', 3, 1),
    ]

    expect(linesToJoin(items)).toEqual([
      { uniqueId: 'A', quantity: 2 },
      { uniqueId: 'B', quantity: 0 },
      { uniqueId: 'X', quantity: 3 },
      { uniqueId: 'Y', quantity: 0 },
    ])
  })

  it('returns nothing when every product is on one line', () => {
    const linesToJoin = onNewPage()

    expect(linesToJoin([product('A', 2), deposit('a', 0, 2)])).toEqual([])
  })

  it('gives up on a product that is on two lines again after two updates', () => {
    const linesToJoin = onNewPage()

    expect(linesToJoin(twoLines('826097'))).toHaveLength(2)
    expect(linesToJoin(twoLines('826097'))).toHaveLength(2)
    expect(linesToJoin(twoLines('826097'))).toEqual([])
  })

  it('still joins the lines of another product after it gave up on one', () => {
    const linesToJoin = onNewPage()

    linesToJoin(twoLines('826097'))
    linesToJoin(twoLines('826097'))

    expect(
      linesToJoin([
        ...twoLines('826097'),
        ...twoLines('454623').map(shifted(4)),
      ])
    ).toEqual([
      { uniqueId: '454623-A', quantity: 2 },
      { uniqueId: '454623-B', quantity: 0 },
    ])
  })
})

// Moves the lines of a cart further down a longer cart
function shifted(by: number) {
  return <T extends { parentItemIndex: number | null }>(item: T) => ({
    ...item,
    parentItemIndex:
      item.parentItemIndex === null ? null : item.parentItemIndex + by,
  })
}

describe('linesAfterJoining', () => {
  it('puts the whole quantity on the first line and drops the other line with its deposit', () => {
    const items = [
      product('A', 1),
      product('B', 1),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
    ]

    const update = [
      { uniqueId: 'A', quantity: 2 },
      { uniqueId: 'B', quantity: 0 },
    ]

    expect(linesAfterJoining(items, update)).toEqual([
      product('A', 1, { quantity: 2 }),
      deposit('a', 0, 2),
    ])
  })

  it('gives the deposit the quantity it has for each unit of the product', () => {
    // Two bottles in a pack: two deposits for every pack
    const items = [
      product('A', 3),
      product('B', 1),
      deposit('a', 0, 6),
      deposit('b', 1, 2),
    ]

    const update = [
      { uniqueId: 'A', quantity: 4 },
      { uniqueId: 'B', quantity: 0 },
    ]

    expect(linesAfterJoining(items, update)).toEqual([
      product('A', 3, { quantity: 4 }),
      deposit('a', 0, 8),
    ])
  })

  it('points a deposit further down the cart to the new place of its product', () => {
    const water = { id: '454623' }
    const items = [
      product('A', 1),
      product('B', 1),
      product('W', 5, water),
      deposit('a', 0, 1),
      deposit('b', 1, 1),
      deposit('w', 2, 5),
    ]

    const update = [
      { uniqueId: 'A', quantity: 2 },
      { uniqueId: 'B', quantity: 0 },
    ]

    expect(linesAfterJoining(items, update)).toEqual([
      product('A', 1, { quantity: 2 }),
      product('W', 5, water),
      deposit('a', 0, 2),
      deposit('w', 1, 5),
    ])
  })

  it('leaves a line that the update does not move or change untouched', () => {
    const bread = product('X', 3, { id: '111' })
    const items = [
      bread,
      product('A', 1),
      product('B', 1),
      deposit('a', 1, 1),
      deposit('b', 2, 1),
    ]

    const update = [
      { uniqueId: 'A', quantity: 2 },
      { uniqueId: 'B', quantity: 0 },
    ]

    expect(linesAfterJoining(items, update)[0]).toBe(bread)
  })

  it('returns the lines as they are when there is nothing to join', () => {
    const items = [product('A', 2), deposit('a', 0, 2)]

    expect(linesAfterJoining(items, [])).toEqual(items)
  })
})

describe('saysOnlyThatShippingChanged', () => {
  // Checkout answers the update that joins the lines with this notice, and
  // the storefront shows every notice
  const shippingNotice = {
    code: 'changedFreightPrice',
    status: 'warning',
    text: 'S-a modificat valoarea transportului',
  }

  const cart = (value: number, generalMessages: Array<{ code: string }>) => ({
    value,
    messages: { couponMessages: [], generalMessages },
  })

  it('is true when the total is the same and the notice is the only message', () => {
    expect(
      saysOnlyThatShippingChanged(cart(8033, []), cart(8033, [shippingNotice]))
    ).toBe(true)
  })

  it('is false when the total changed', () => {
    expect(
      saysOnlyThatShippingChanged(cart(8033, []), cart(8533, [shippingNotice]))
    ).toBe(false)
  })

  it('is false when Checkout says something else too', () => {
    const limit = {
      code: 'itemMaxQuantityLimitReached',
      status: 'error',
      text: 'Cantitate maxima',
    }

    expect(
      saysOnlyThatShippingChanged(
        cart(8033, []),
        cart(8033, [shippingNotice, limit])
      )
    ).toBe(false)
  })

  it('is false when the cart comes without messages', () => {
    expect(saysOnlyThatShippingChanged(cart(8033, []), { value: 8033 })).toBe(
      false
    )
  })

  it('is false when there is no message', () => {
    expect(saysOnlyThatShippingChanged(cart(8033, []), cart(8033, []))).toBe(
      false
    )
  })
})
