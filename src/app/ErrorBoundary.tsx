import { Component, type ReactNode } from 'react'
import { Note } from '../ui'

/** Keeps a failing panel from taking the whole screen down. */
export class ErrorBoundary extends Component<{ children: ReactNode; what?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error(error)
  }

  render() {
    if (this.state.error) {
      return (
        <Note tone="bad" title={`${this.props.what ?? 'This part'} could not be drawn`}>
          {this.state.error.message}
        </Note>
      )
    }
    return this.props.children
  }
}
