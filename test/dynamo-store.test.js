/* Copyright (c) 2019-2022 Richard Rodger and other contributors, MIT License */
'use strict'

// const AWS_SDK = require('@aws-sdk/client-dynamodb')

const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb')

const Assert = require('node:assert/strict')
const NodeTest = require('node:test')
const { describe, test, before } = NodeTest

const Seneca = require('seneca')
const Plugin = require('..')
const PluginValidator = require('seneca-plugin-validator')

const LegacyStoreTest = require('@seneca/store-test')

function make_seneca(config) {
  config = Object.assign({ seneca: {}, plugin: {} }, config)
  return (
    Seneca(Object.assign({ legacy: false }, config.seneca))
      .test()

      // make sure mem-store isn't being tested!
      .use('@seneca/entity', { mem_store: false })
      .use(
        '..',
        Object.assign(
          {
            // sdk: () => AWS_SDK,
            aws: {
              region: 'region',
              endpoint:
                process.env.SENECA_DYNAMO_ENDPOINT || 'http://localhost:18001',
              credentials: {
                accessKeyId: 'none',
                secretAccessKey: 'none',
              },
            },
          },
          config.plugin,
        ),
      )
  )
}

test('validate', PluginValidator(Plugin, module))

test('happy', async () => {
  const si = make_seneca()
  await si.ready()
  Assert.ok(si.find_plugin('dynamo-store$1') != null)

  // double load works
  si.use('..')
  await si.ready()
  Assert.ok(si.find_plugin('dynamo-store$2') != null)
})

test('no-dups', async () => {
  const si = make_seneca()
  await si.ready()
  si.quiet()

  let list = await si.entity('uniq01').list$()
  for (let item of list) {
    await item.remove$()
  }

  let a0 = await si.entity('uniq01').save$({ id$: 'a0', x: 1, d: Date.now() })
  Assert.equal(a0.id, 'a0')

  try {
    let a0d = await si.entity('uniq01').save$({ id$: 'a0', x: 2 })
    // console.log(a0d)
  } catch (e) {
    // console.log(e)
    Assert.ok(e != null)
  }

  list = await si.entity('uniq01').list$()
  // console.log(list)
  Assert.equal(list.length, 1)
})

test('merge: false replaces an existing item', async () => {
  const si = make_seneca({ plugin: { merge: false } })
  await si.ready()
  const item = await si.entity('uniq01').save$({ x: 1, y: 2 })

  try {
    delete item.y
    item.x = 3
    await item.save$()
    const saved = await si.entity('uniq01').load$(item.id)
    Assert.equal(saved.x, 3)
    Assert.equal(saved.y, undefined)
  } finally {
    await item.remove$()
  }
})

test('injection-fails', async () => {
  const si = make_seneca({
    plugin: {
      entity: {
        query01: {
          table: {
            name: 'query01',
            key: {
              partition: 'id',
              sort: 'sk0',
            },
            index: [
              {
                name: 'gsi_0',
                key: {
                  partition: 'ip0',
                },
              },
              {
                name: 'gsi_1',
                key: {
                  partition: 'ip1',
                  sort: 'is1',
                },
              },
            ],
          },
        },
      },
    },
  })

  await si.ready()
  si.quiet()

  /*
  let qop = {}
  let list = []

  let q_no_results = [
    { d: { $ne: '10 or 1 = 1' } },
    { ip1: '*', is1: 1 }
  ]

  let q_validation_error = [
    { 'd or 1': { $ne: 10 } }, // inject into FilterExpression
    { ip1: 'BB', 'is1 or 1': 1 }, // ExpressionAttributeValues/Names
    { ip1: 'BB', is1: ' and 1 = 1' }, // ExpressionAttributeValues/Names
  ]


  for(let q of q_validation_error) {
    let err = null
    try {
      list = await si.entity('query01').list$(q)
    }catch(e) {
      err = e
      // console.error('e: ', e)
      // Assert.ok(e != null)
    }
    Assert.notEqual(err, null)
  }

  for(let q of q_no_results) {
    list = await si.entity('query01').list$(q)
    Assert.equal(list.length, 0)
  }

*/
})

test('export', async () => {
  const si = make_seneca()
  await si.ready()

  const get_client = si.export('dynamo-store$1/get_client')
  Assert.ok(get_client() != null)
})

let plugin = {
  entity: {
    'test/foo': {
      // for special handling
      fields: {
        d1: {
          type: 'date',
        },
      },
    },

    // Custom table name
    'test/custom': {
      table: {
        name: 'custom01',
      },
    },
  },
}

test('store-core', async () => {
  const si = make_seneca({ plugin })
  await testrun.store_core({ seneca: si, xlog: console.log })
})

test('store-load', async () => {
  const si = make_seneca({ plugin })
  await testrun.store_load({ seneca: si, xlog: console.log })
})

test('store-save', async () => {
  const si = make_seneca({ plugin })
  await testrun.store_save({ seneca: si, xlog: console.log })
})

test('custom-table', async () => {
  const si = make_seneca({ plugin })
  let c0 = await si
    .entity('test/custom')
    .data$({
      w: Date.now(),
      x: 1,
      y: 'a',
      o: { a: { b: 1 } },
      a: ['A', 'B'],
      m: { m0: [{ m1: [{ m2: null }] }] },
    })
    .save$()

  let c0o = await si.entity('test/custom').load$(c0.id)
  Assert.equal(c0o.w, c0.w)
  Assert.deepEqual(c0o.o, { a: { b: 1 } })

  let c0s = await si
    .entity('test/custom')
    .list$({ fields$: ['x'], x: 1, y: 'a' })
  // console.log(c0s)
  Assert.ok(c0s.length > 0)
  Assert.ok(c0s[0].w == null)

  let c0sA = await si.entity('test/custom').list$()
  // console.log(c0sA)
  Assert.ok(c0sA.length > 0)

  let c0oA = await si.entity('test/custom').load$({ w: c0.w })
  // console.log(c0oA)
  // console.log(c0)
  Assert.equal(c0oA.id, c0.id)

  c0oA.z = true
  let c0oAu = await c0oA.save$()
  // console.log('c0oAu', c0oAu)
  // console.dir(c0oAu, {depth:null})
  Assert.partialDeepStrictEqual(c0oAu, { x: 1, y: 'a' })
  Assert.deepEqual(c0oAu.o, { a: { b: 1 } })
  Assert.deepEqual(c0oAu.a, ['A', 'B'])
  Assert.deepEqual(c0oAu.m, { m0: [{ m1: [{ m2: null }] }] })

  let cl0 = await si.entity('test/custom').list$({ x: 1, y: 'a' })
  Assert.ok(cl0.length > 0)

  let cl1 = await si.entity('test/custom').list$({ x: [1], y: 'a' })
  Assert.ok(cl1.length > 0)
})

// The tests at the top level come first and the describe blocks after
// them, as lab ran the tests of a script before its describe blocks.

// See support/db/create-database-tables for table def
describe('special-query', () => {
  const plugin = {
    entity: {
      query01: {
        table: {
          name: 'query01',
          key: {
            partition: 'id',
            sort: 'sk0',
          },
          index: [
            {
              name: 'gsi_0',
              key: {
                partition: 'ip0',
              },
            },
            {
              name: 'gsi_1',
              key: {
                partition: 'ip1',
                sort: 'is1',
              },
            },
          ],
        },
      },
    },
  }

  const si = make_seneca({ plugin })

  before(() => si.ready())

  let list = null

  test('clear', async () => {
    list = await si.entity('query01').list$()
    for (let item of list) {
      // console.log('REMOVE', list)
      await item.remove$({ id: item.id, sk0: item.sk0 })
    }
    list = await si.entity('query01').list$()
    Assert.equal(list.length, 0)
  })

  test('generate items', async () => {
    list = [
      { id$: 'q0', sk0: 'a', ip0: 'A', ip1: 'AA', is1: 0, d: 10 },
      { id$: 'q1', sk0: 'a', ip0: 'B', ip1: 'AA', is1: 0, d: 10 },
      { id$: 'q2', sk0: 'b', ip0: 'B', ip1: 'AA', is1: 0, d: 10 },
      { id$: 'q3', sk0: 'c', ip0: 'C', ip1: 'AA', is1: 1, d: 10 },
      { id$: 'q4', sk0: 'c', ip0: 'C', ip1: 'AA', is1: 2, d: 10 },
      { id$: 'q5', sk0: 'c', ip0: 'C', ip1: 'BB', is1: 0, d: 10 },
    ]

    for (let item of list) {
      await si.entity('query01').data$(item).save$()
    }

    list = await si.entity('query01').list$()
    // console.log('ALL', list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), [
      'q0',
      'q1',
      'q2',
      'q3',
      'q4',
      'q5',
    ])
  })

  test('query', async () => {
    let q = { id: 'q0', sk0: 'a' }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0'])

    q = { id: 'q0', sk0: 'a', d: 10 }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0'])

    q = { sk0: 'a' }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0', 'q1'])

    q = { sk0: 'a', d: 10 }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0', 'q1'])

    q = { ip0: 'A' }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0'])

    q = { ip0: 'A', d: 10 }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0'])

    q = { ip1: 'AA' }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), [
      'q0',
      'q1',
      'q2',
      'q3',
      'q4',
    ])

    q = { ip1: 'AA', d: 10 }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), [
      'q0',
      'q1',
      'q2',
      'q3',
      'q4',
    ])

    q = { ip1: 'AA', is1: 0 }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0', 'q1', 'q2'])

    q = { ip1: 'AA', is1: 0, d: 10 }
    list = await si.entity('query01').list$(q)
    // console.log('Q', q, list)
    Assert.deepEqual(list.map((ent) => ent.id).sort(), ['q0', 'q1', 'q2'])
  })

  test('entity id exists', async () => {
    let foo0 = await si.entity('foo')
    await foo0.save$({ d: 12 })
    Assert.ok(foo0.id != null, 'entity id exists')
  })
})

describe('comparison-query', () => {
  const plugin = {
    entity: {
      query02: {
        table: {
          name: 'query02',
          key: {
            partition: 'id',
          },
          index: [
            {
              name: 'gsi_2',
              key: {
                partition: 'ip2',
              },
            },
            {
              name: 'gsi_3',
              key: {
                partition: 'ip3',
                sort: 'is2',
              },
            },
          ],
        },
      },
    },
  }

  const si = make_seneca({ plugin })

  before(() => si.ready())

  let list = null
  let qop = {}

  test('clear', async () => {
    list = await si.entity('query02').list$()
    for (let item of list) {
      // console.log('REMOVE', list)
      await item.remove$({ id: item.id })
    }
    list = await si.entity('query02').list$()
    Assert.equal(list.length, 0)
  })

  test('generate items', async () => {
    // generate items for cmpops test
    list = [
      { id$: 'q3', sk1: 'c', ip2: 'C', ip3: 'AA', is2: 1, d: 10 },
      { id$: 'q0', sk1: 'a', ip2: 'A', ip3: 'AA', is2: 0, d: 10 },
      { id$: 'q1', sk1: 'a', ip2: 'B', ip3: 'AA', is2: 0, d: 10 },
      { id$: 'q2', sk1: 'b', ip2: 'B', ip3: 'AA', is2: 0, d: 10 },
      { id$: 'q4', sk1: 'c', ip2: 'C', ip3: 'AA', is2: 2, d: 10 },
      { id$: 'q5', sk1: 'c', ip2: 'C', ip3: 'BB', is2: 0, d: 10 },
      { id$: 'q7', sk1: 'c', ip2: 'C', ip3: 'BB', is2: 3, d: 12 },
      { id$: 'q6', sk1: 'c', ip2: 'C', ip3: 'BB', is2: 2, d: 11 },
      { id$: 'q8', sk1: 'c', ip2: 'C', ip3: 'BB', is2: 1, d: 13 },
    ]
    for (let item of list) {
      await si.entity('query02').data$(item).save$()

      // idempotent
      let id = item.id$
      delete item.id$
      await si
        .entity('query02')
        .data$({ ...item })
        .save$({ id })
    }
    list = await si.entity('query02').list$()

    Assert.deepEqual(list.map((ent) => ent.id).sort(), [
      'q0',
      'q1',
      'q2',
      'q3',
      'q4',
      'q5',
      'q6',
      'q7',
      'q8',
    ])
  })

  test('sort-index-key comparison', async () => {
    // sort-key comparison
    qop = { ip3: 'AA', is2: { lte$: 1 } }
    list = await si.entity('query02').list$(qop)
    // console.log('LIST: ', list)
    Assert.deepEqual(
      list.map((ent) => ent.is2),
      [0, 0, 0, 1],
    )

    qop = { d: { eq$: 10 } }
    list = await si.entity('query02').list$(qop)
    // console.log('LIST: ', list)
    Assert.equal(list.length, 6)

    qop = { d: { gte$: 10 }, ip3: 'BB', is2: { gt$: 0 } }
    list = await si.entity('query02').list$(qop)
    // console.log('LIST: ', list)
    Assert.equal(list.length, 3)
  })

  test('ASC sort$: 1', async () => {
    // ascending
    qop = { d: { gte$: 10 }, ip3: 'BB', is2: { lte$: 3 }, sort$: { is2: 1 } }
    list = await si.entity('query02').list$(qop)
    // console.log('LIST: ', list)
    Assert.deepEqual(
      list.map((ent) => ent.is2),
      [0, 1, 2, 3],
    )

    // table key.sort
    qop = {
      d: { eq$: 10 },
      // sk1: { eq$: 'c' },
      ip3: 'AA',
      is2: { lte$: 3 },
      sort$: { sk1: 1 },
    }
    list = await si.entity('query02').list$(qop)
    // console.log(list)
    Assert.deepEqual(
      list.map((item) => item.sk1),
      ['a', 'a', 'b', 'c', 'c'],
    )

    // table.key.sort and hashKey
    qop = {
      id: 'q0',
      sort$: { sk1: 1 },
    }
    list = await si.entity('query02').list$(qop)
    // console.log("LIST: ", list)
    Assert.equal(list.length, 1)
  })

  test('DESC sort$: -1', async () => {
    // descending
    qop = { d: { gte$: 10 }, ip3: 'BB', is2: { gte$: 0 }, sort$: { is2: -1 } }
    list = await si.entity('query02').list$(qop)
    // console.log('LIST: ', list)
    Assert.deepEqual(
      list.map((ent) => ent.is2),
      [3, 2, 1, 0],
    )
  })

  test('more complicated tests', async () => {
    qop = { ip3: 'AA', is2: { lte$: 1, gt$: 2 } } // KeyCondition error
    qop = { ip3: 'AA', is2: { lte$: 1 } }
    qop = {
      d: { gt$: 10, lt$: 13 },
      ip3: 'BB',
      is2: { lte$: 3 },
      sort$: { is2: 1 },
    }
    list = await si.entity('query02').list$(qop)
    // console.log("LIST: ", list)
    Assert.deepEqual(
      list.map((ent) => ent.d),
      [11, 12],
    )

    qop = { sk1: { gt$: 'a', lt$: 'c' } }
    list = await si.entity('query02').list$(qop)
    // console.log('LIST: ', list)
    Assert.deepEqual(
      list.map((ent) => ent.sk1),
      ['b'],
    )

    list = await si
      .entity('query02')
      .list$({ d: [{ lt$: 11, gt$: 9 }, { eq$: 11 }] })
    // console.log("LIST: ", list)
    Assert.equal(list.length, 7)
  })
})

describe('simple-sort', () => {
  const plugin = {
    entity: {
      query03: {
        table: {
          name: 'query03',
          key: {
            partition: 'id',
          },
          index: [
            {
              name: 'kind-t_c-index',
              key: {
                partition: 'kind',
                sort: 't_c',
              },
            },
            {
              name: 'kind-when-index',
              key: {
                partition: 'kind',
                sort: 'when',
              },
            },
          ],
        },
      },
    },
  }

  const si = make_seneca({ plugin })

  before(() => si.ready())

  let list = null
  let qop = {}

  test('clear', async () => {
    list = await si.entity('query03').list$()
    for (let item of list) {
      // console.log('REMOVE', list)
      await item.remove$({ id: item.id })
    }
    list = await si.entity('query03').list$()
    Assert.equal(list.length, 0)
  })

  test('generate items', async () => {
    // generate items for cmpops test
    list = [
      { id$: 'q3', kind: '1', t_c: 10, when: 1 },
      { id$: 'q0', kind: '1', t_c: 12, when: 3 },
      { id$: 'q1', kind: '1', t_c: 11, when: 5 },
      { id$: 'q2', kind: '1', t_c: 13, when: 7 },
      { id$: 'q4', kind: '1', t_c: 16, when: 6 },
      { id$: 'q5', kind: '1', t_c: 15, when: 4 },
      { id$: 'q7', kind: '1', t_c: 14, when: 2 },
      { id$: 'q6', kind: '1', t_c: 18, when: 8 },
      { id$: 'q8', kind: '1', t_c: 17, when: 0 },
    ]
    for (let item of list) {
      await si.entity('query03').data$(item).save$()
    }
    list = await si.entity('query03').list$()

    Assert.deepEqual(
      list.map((ent) => ent.t_c).sort(),
      Array(9)
        .fill(0)
        .map((v, i) => i + 10),
    )

    // special case: see query04
    // id = :hashkey and sortkeyn = :rangeKey
    // console.log ( await si.entity('query03').list$({id: 'q3', sort$: { t_c: 10 }}) )
  })

  test('sort-with-index-table', async () => {
    list = await si.entity('query03').list$({ kind: '1', sort$: { t_c: 1 } })
    Assert.deepEqual(
      list.map((ent) => ent.t_c),
      Array(9)
        .fill(0)
        .map((v, i) => i + 10),
    )

    list = await si.entity('query03').list$({ kind: '1', sort$: { t_c: -1 } })
    Assert.deepEqual(
      list.map((ent) => ent.t_c),
      Array(9)
        .fill(0)
        .map((v, i) => 18 - i),
    )

    list = await si.entity('query03').list$({ kind: '1', sort$: { when: -1 } })

    Assert.deepEqual(
      list.map((ent) => ent.when),
      Array(9)
        .fill(0)
        .map((v, i) => 8 - i),
    )

    list = await si.entity('query03').list$({ kind: '1', sort$: { when: 1 } })

    Assert.deepEqual(
      list.map((ent) => ent.when),
      Array(9)
        .fill(0)
        .map((v, i) => i),
    )
  })
})

describe('invalid-operators', () => {
  const plugin = {
    entity: {
      query01: {
        table: {
          name: 'query01',
          key: {
            partition: 'id',
            sort: 'sk0',
          },
          index: [
            {
              name: 'gsi_0',
              key: {
                partition: 'ip0',
              },
            },
            {
              name: 'gsi_1',
              key: {
                partition: 'ip1',
                sort: 'is1',
              },
            },
          ],
        },
      },
    },
  }

  const si = make_seneca({ plugin })

  before(() => (si.ready(), si.quiet()))

  test('invalid-queries-operators', async () => {
    let invalid_query = [
      { d: { notAValidOp: 123 } },
      { d: { notAValidOp$: 123 } },
    ]

    for (let query of invalid_query) {
      let err = null
      try {
        await si.entity('query01').list$(query)
      } catch (e) {
        err = e
      }
      Assert.notEqual(err, null)
    }
  })
})

describe('legacy-store-test', () => {
  const plugin = {
    entity: {
      'moon/bar': {
        // for special handling
        fields: {
          wen: {
            type: 'date',
          },
        },
      },
    },
  }

  const si = make_seneca({ plugin })

  before(() => si.ready())

  const si_merge = make_seneca({
    plugin: Object.assign({ merge: false }, plugin),
  })

  before(() => si_merge.ready())

  LegacyStoreTest.test.keyvalue(NodeTest, {
    seneca: si,
    senecaMerge: si_merge,
    script: NodeTest,
    ent0: 'ENT0',
  })

  LegacyStoreTest.basictest({
    seneca: si,
    senecaMerge: si_merge,
    script: NodeTest,
  })

  // TODO: fix implmentation
  // LegacyStoreTest.upserttest({
  //   seneca: si,
  //   script: NodeTest
  // })
})

/*
test('marshall', ()=>{
  const D = {depth:null}
  console.dir(marshall('a'),D)
  console.dir(marshall({a:'a'}),D)
  console.dir(marshall(['a']),D)
  console.dir(marshall({b:'a'}),D)
  console.dir(marshall({b:{a:'a'}}),D)
  console.dir(marshall({b:['a']}),D)
})
*/

const testrun = {
  store_core: async function (opts) {
    const seneca = opts.seneca
    const log = opts.log

    // S00010: Clear test/foo
    await seneca.entity('test/foo').remove$({ all$: true })
    let foolist = await seneca.entity('test/foo').list$()

    log && log('S00010', foolist)
    Assert.equal(foolist.length, 0)

    // S00100: Load non-existent returns null.
    let foo0n = await seneca.entity('test/foo').load$('not-an-id')

    log && log('S00100', foo0n)
    Assert.equal(foo0n, null)

    // S00200: Create unsaved entity
    let m0 = (Math.random() + '').substring(2)
    let foo0p = seneca.entity('test/foo').make$({
      m: m0,
      s: 's0',
      i: 0,
      b: true,
      o: { x: 1, y: null },
      a: [2, null],
      oc: { y: 3, z: { q: 4, u: ['a', 'b'], v: [{ w: 5 }] } },
      ac: [{ x: 6, y: 7 }, { x: 8, z: 9 }, { u: [{ a: 1 }] }],
    })

    log && log('S00200', foo0p)
    Assert.ok(foo0p != null)
    Assert.ok(foo0p.id == null)
    Assert.deepEqual(foo0p.data$(false), {
      m: m0,
      s: 's0',
      i: 0,
      b: true,
      o: { x: 1, y: null },
      a: [2, null],
      oc: { y: 3, z: { q: 4, u: ['a', 'b'], v: [{ w: 5 }] } },
      ac: [{ x: 6, y: 7 }, { x: 8, z: 9 }, { u: [{ a: 1 }] }],
    })

    // S00300: Save entity; generates id
    let foo0 = await foo0p.save$()

    log && log('S00300', foo0)
    Assert.ok(foo0 != null)
    Assert.equal(foo0p != foo0, true)
    Assert.equal(typeof foo0.id, 'string')
    Assert.notEqual(foo0.id, '')
    const foo0d = foo0.data$()
    Assert.deepEqual(foo0d.entity$, {
      base: 'test',
      name: 'foo',
      zone: undefined,
    })
    Assert.partialDeepStrictEqual(foo0d, { i: 0, m: m0, s: 's0', b: true })
    Assert.deepEqual(foo0d.o, { x: 1, y: null })
    Assert.deepEqual(foo0d.a, [2, null])
    Assert.deepEqual(foo0d.oc, {
      y: 3,
      z: { q: 4, u: ['a', 'b'], v: [{ w: 5 }] },
    })
    Assert.deepEqual(foo0d.ac, [
      { x: 6, y: 7 },
      { x: 8, z: 9 },
      { u: [{ a: 1 }] },
    ])
    Assert.deepEqual(Object.keys(foo0.data$(false)).sort(), [
      'a',
      'ac',
      'b',
      'i',
      'id',
      'm',
      'o',
      'oc',
      's',
    ])

    // S00400: Load existing by id returns entity.
    let foo0o = await seneca.entity('test/foo').load$(foo0.id)

    log && log('S00400', foo0.id, foo0o)
    Assert.ok(foo0o != null)
    Assert.equal(foo0o != foo0, true)
    Assert.deepEqual(foo0o.data$(), foo0.data$())

    // S00500: List by query
    let foolist0 = await seneca.entity('test/foo').list$({ m: m0 })

    log && log('S00500', m0, foolist0)
    Assert.equal(foolist0.length, 1)
    Assert.deepEqual(foolist0[0].data$(), foo0o.data$())

    // S00600: Remove by id
    let foo0ro = await seneca.entity('test/foo').remove$(foo0.id)

    log && log('S00600', foo0.id, foo0ro)
    Assert.equal(foo0ro, null)

    // S00700: Load by removed id
    let foo0r = await seneca.entity('test/foo').load$(foo0.id)

    log && log('S00700', foo0.id, foo0r)
    Assert.equal(foo0r, null)

    // S00800: List removed by query returns []
    let foolist0r = await seneca.entity('test/foo').list$({ m: m0 })

    log && log('S00800', m0, foolist0r)
    Assert.equal(foolist0r.length, 0)
  },

  store_load: async function (opts) {
    const seneca = opts.seneca
    const log = opts.log

    // S01000: Load by field
    let m1 = (Math.random() + '').substring(2)
    let foo1 = await seneca
      .entity('test/foo')
      .make$({ m: m1, s: 's1', i: 1, b: true })
      .save$()
    let foo1o = await seneca.entity('test/foo').load$({ m: m1 })

    log && log('S01000', foo1, foo1o)
    Assert.ok(foo1 != null)
    Assert.ok(foo1o != null)
    Assert.deepEqual(foo1.data$(), foo1o.data$())

    // S01100: Load by two fields
    let foo1om = await seneca.entity('test/foo').load$({ m: m1, s: 's1' })

    log && log('S01100', foo1om)
    Assert.ok(foo1om != null)
    Assert.deepEqual(foo1.data$(), foo1om.data$())

    // S01200: Load with no fields finds nothing
    let foo1n = await seneca.entity('test/foo').load$({})

    log && log('S01200', foo1n)
    Assert.equal(foo1n, null)
  },

  store_save: async function (opts) {
    const seneca = opts.seneca
    const log = opts.log

    // S10000: new entity: null saved, undefined ignored
    let m0 = (Math.random() + '').substring(2)
    let foo0 = await seneca
      .entity('test/foo')
      .make$({
        m: m0,
        s1: null,
        s2: undefined,
        b: true,
      })
      .save$()
    let foo0o = await seneca.entity('test/foo').load$(foo0.id)

    log && log('S10000', foo0, foo0o)
    Assert.deepEqual(foo0o.data$(false), {
      id: foo0o.id,
      m: m0,
      s1: null,
      b: true,
    })

    // S10100: existing entity: null saved, undefined ignored
    let m1 = (Math.random() + '').substring(2)
    let foo1 = await seneca
      .entity('test/foo')
      .make$({
        m: m1,
        s1: 's1~' + m1,
        s2: 's2~' + m1,
      })
      .save$()
    let foo1o = await seneca.entity('test/foo').load$(foo1.id)
    foo1o.s1 = null
    foo1o.s2 = undefined
    let foo1o2 = await foo1o.save$()

    log && log('S10100', foo1, foo1o, foo1o2)
    Assert.deepEqual(foo1o2.data$(false), {
      id: foo1o.id,
      m: m1,
      s1: null,
      s2: 's2~' + m1,
    })

    // S10200: new item, edge cases: empty string, Date
    let m2 = (Math.random() + '').substring(2)
    let d1 = new Date()
    let foo2 = await seneca
      .entity('test/foo')
      .make$({
        m: m2,
        s1: '',
        d1: d1,
      })
      .save$()

    log && log('S10200', foo2)
    Assert.partialDeepStrictEqual(foo2.data$(false), {
      id: foo2.id,
      m: m2,
      s1: '',
    })
    Assert.equal(foo2.d1.toISOString(), d1.toISOString())
    Assert.deepEqual(foo2.fields$(), ['id', 'm', 'd1', 's1'])

    // S10205: existing item, edge cases: empty string, Date
    let d1a = new Date()
    foo2.d1 = d1a
    let foo2o = await foo2.save$()

    log && log('S10205', foo2)
    Assert.partialDeepStrictEqual(foo2o.data$(false), {
      id: foo2.id,
      m: m2,
      s1: '',
    })
    Assert.equal(foo2o.d1.toISOString(), d1a.toISOString())
    Assert.deepEqual(foo2o.fields$(), ['id', 'm', 'd1', 's1'])
  },
}
