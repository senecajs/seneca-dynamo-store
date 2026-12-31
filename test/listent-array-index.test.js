/* Copyright (c) 2026, MIT License */
'use strict'

const Assert = require('node:assert/strict')
const NodeTest = require('node:test')
const { test } = NodeTest
const { unmarshall } = require('@aws-sdk/util-dynamodb')
const DynamoDBClient = require('@aws-sdk/client-dynamodb')
const Plugin = require('..')

const intern = Plugin.intern

function fakeSeneca() {
  return {
    util: {
      clean: (value) => JSON.parse(JSON.stringify(value)),
    },
  }
}

function fakeEntity() {
  return {
    make$: (item) => unmarshall(item),
  }
}

test('uses a Scan filter for an array-valued index partition key', async () => {
  const commands = []
  const ctx = {
    options: { marshall: {} },
    client: {
      send: async (command) => {
        commands.push(command)
        return { Items: [] }
      },
    },
  }
  const ti = {
    name: 'items',
    index: [{ name: 'by-group', key: { partition: 'group' } }],
  }

  await new Promise((resolve, reject) => {
    intern.listent(
      ctx,
      fakeSeneca(),
      fakeEntity(),
      ti,
      { group: ['red', 'blue'] },
      (error, result) => {
        if (error) reject(error)
        else {
          Assert.deepEqual(result, [])
          resolve()
        }
      },
    )
  })

  Assert.equal(commands.length, 1)
  Assert.ok(commands[0] instanceof DynamoDBClient.ScanCommand)
  Assert.equal(commands[0].input.IndexName, undefined)
  Assert.match(commands[0].input.FilterExpression, /#group/)
  Assert.match(commands[0].input.FilterExpression, / or /)
})

test('uses a Scan filter for an array-valued index sort key', async () => {
  const commands = []
  const ctx = {
    options: { marshall: {} },
    client: {
      send: async (command) => {
        commands.push(command)
        return { Items: [] }
      },
    },
  }
  const ti = {
    name: 'items',
    index: [{ name: 'by-group-kind', key: { partition: 'group', sort: 'kind' } }],
  }

  await new Promise((resolve, reject) => {
    intern.listent(
      ctx,
      fakeSeneca(),
      fakeEntity(),
      ti,
      { group: 'red', kind: ['one', 'two'] },
      (error) => (error ? reject(error) : resolve()),
    )
  })

  Assert.equal(commands.length, 1)
  Assert.ok(commands[0] instanceof DynamoDBClient.ScanCommand)
  Assert.equal(commands[0].input.IndexName, undefined)
  Assert.match(commands[0].input.FilterExpression, /#kind/)
  Assert.match(commands[0].input.FilterExpression, / or /)
})
