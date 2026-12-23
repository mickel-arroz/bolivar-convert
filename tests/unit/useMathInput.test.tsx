import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useMathInput } from '@/hooks/useMathInput'

function Harness({ initial, onValue }: { initial: string; onValue: (v: string) => void }) {
  const [value, setValue] = useState(initial)
  const { inputProps } = useMathInput(value, (v) => {
    setValue(v)
    onValue(v)
  })
  return (
    <>
      <input aria-label="monto" {...inputProps} />
      <button onClick={() => setValue('1015.76')}>elegir</button>
    </>
  )
}

function setup(initial = '') {
  const onValue = vi.fn()
  render(<Harness initial={initial} onValue={onValue} />)
  const input = screen.getByLabelText('monto')
  return {
    input,
    delivered: () => onValue.mock.calls.map(([v]) => v),
    write: (text: string) => {
      fireEvent.focus(input)
      fireEvent.change(input, { target: { value: text } })
    },
  }
}

describe('useMathInput — lo que entrega', () => {
  it.each([
    ['1,5', ['1.5', '1.5']],
    ['1.5', ['1.5', '1.5']],
    ['10+5', ['15', '15']],
    ['1000+15,76', ['1015.76', '1015.76']],
    ['', ['', '']],
    ['10+', []],
  ])('escribir «%s» y salir entrega siempre lo mismo, con punto', (typed, expected) => {
    const { input, delivered, write } = setup('7')
    write(typed)
    fireEvent.blur(input)

    expect(delivered()).toEqual(expected)
  })

  it('entrar y salir varias veces no altera el valor', () => {
    const { input, delivered } = setup('1015.76')
    for (let i = 0; i < 3; i++) {
      fireEvent.focus(input)
      fireEvent.blur(input)
    }

    expect(delivered()).toEqual(['1015.76', '1015.76', '1015.76'])
    expect(input).toHaveValue('1015,76')
  })
})

describe('useMathInput — lo que muestra', () => {
  it.each([
    ['1015.76', '1015,76'],
    ['0.00', '0,00'],
    ['100', '100'],
    ['', ''],
  ])('el valor «%s» del padre se ve «%s», sin separador de miles', (initial, shown) => {
    expect(setup(initial).input).toHaveValue(shown)
  })

  it('un valor puesto desde fuera se ve con coma', () => {
    const { input } = setup()
    fireEvent.click(screen.getByText('elegir'))

    expect(input).toHaveValue('1015,76')
  })

  it.each(['1.5', '1.', '10*1.5', '10+'])('mientras se escribe «%s» no se reescribe', (typed) => {
    const { input, write } = setup()
    write(typed)

    expect(input).toHaveValue(typed)
  })

  it('al salir, la operación queda como resultado con coma', () => {
    const { input, write } = setup()
    write('10*1.55')
    fireEvent.blur(input)

    expect(input).toHaveValue('15,5')
  })

  it('al salir con una operación incompleta vuelve al último valor', () => {
    const { input, write } = setup('7.5')
    write('10+')
    fireEvent.blur(input)

    expect(input).toHaveValue('7,5')
  })
})
