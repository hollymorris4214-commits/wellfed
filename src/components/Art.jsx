import { useContext } from 'react'
import { PortraitContext } from './portraitContext'
import { portraitSource } from '../utils/portraits'

export default function Art({ name, className = '' }) {
  const { current } = useContext(PortraitContext)
  const person = ['calm', 'bright', 'low', 'body'].includes(name)
  const base = import.meta.env.BASE_URL
  return (
    <img
      alt=""
      className={'paint ' + className + (person ? ' portrait-art' : '')}
      src={
        person
          ? portraitSource(current, name, base)
          : base + 'art/' + name + '.webp'
      }
    />
  )
}
