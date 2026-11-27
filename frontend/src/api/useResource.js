import { useCallback, useEffect, useState } from 'react'

export function useResource(loader, dependencies = []) {
  const [state, setState] = useState({
    data: null,
    loading: true,
    offline: false,
    error: null,
  })

  const reload = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }))
    try {
      const result = await loader()
      setState({
        data: result.data,
        loading: false,
        offline: Boolean(result.offline),
        error: null,
      })
    } catch (error) {
      setState({ data: null, loading: false, offline: false, error })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies)

  useEffect(() => {
    reload()
  }, [reload])

  return { ...state, reload }
}
