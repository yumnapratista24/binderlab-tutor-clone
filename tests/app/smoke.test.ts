import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

describe('app smoke', () => {
  it('mounts a component in the nuxt environment', () => {
    const Comp = defineComponent({ render: () => h('p', 'halo') })
    expect(mount(Comp).text()).toBe('halo')
  })
})
