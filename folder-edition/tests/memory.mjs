// In-memory subset of File System Access. No host filesystem operations.
export function memoryFolder(name = 'demo', permission = 'granted') {
    const files = new Map()
    const dirs = new Set([''])
    const events = []
    const faults = []
    const state = { permission, requests: 0, queries: 0 }
    function checkpoint(op, path) {
        events.push([op, path])
        const index = faults.findIndex(f => f.op === op && f.path === path)
        if (index >= 0) {
            const { error } = faults.splice(index, 1)[0]
            throw new DOMException('synthetic ' + error, error)
        }
        if (state.permission !== 'granted') throw new DOMException('synthetic revoked', 'NotAllowedError')
    }
    function component(value) {
        if (!value || value === '.' || value === '..' || /[\\/:*?"<>|]/.test(value)) throw TypeError('Invalid name')
        return value
    }
    function directory(prefix, leaf) {
        return {
            name: leaf, kind: 'directory',
            async queryPermission({ mode }) {
                if (mode !== 'readwrite') throw Error('Expected readwrite')
                state.queries++
                return state.permission
            },
            async requestPermission({ mode }) {
                if (mode !== 'readwrite') throw Error('Expected readwrite')
                state.requests++
                return (state.permission = state.nextGrant ?? state.permission)
            },
            async getDirectoryHandle(child, { create = false } = {}) {
                const key = prefix + component(child) + '/'
                checkpoint('dir', key)
                if (!dirs.has(key) && !create) throw new DOMException('missing', 'NotFoundError')
                dirs.add(key)
                return directory(key, child)
            },
            async getFileHandle(filename, { create = false } = {}) {
                const path = prefix + component(filename)
                checkpoint('file', path)
                if (!files.has(path) && !create) throw new DOMException('missing', 'NotFoundError')
                if (!files.has(path)) files.set(path, new Blob())
                return {
                    name: filename, kind: 'file',
                    async getFile() {
                        checkpoint('read', path)
                        return files.get(path)
                    },
                    async createWritable() {
                        checkpoint('open', path)
                        let pending = new Blob()
                        return {
                            async write(chunk) {
                                checkpoint('write', path)
                                pending = new Blob([chunk])
                            },
                            async close() {
                                checkpoint('close', path)
                                files.set(path, pending)
                                events.push(['committed', path])
                            },
                            async abort() { events.push(['abort', path]) },
                        }
                    },
                }
            },
        }
    }
    return {
        root: directory('', name), files, events, state,
        fail(op, path, error = 'QuotaExceededError') { faults.push({ op, path, error }) },
        put(path, data) { files.set(path, new Blob([data])) },
        async text(path) {
            if (!files.has(path)) throw Error('No test file ' + path)
            return files.get(path).text()
        },
        paths(op = 'committed') { return events.filter(([event]) => event === op).map(([, path]) => path) },
    }
}
