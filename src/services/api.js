// Backend integration (Express + MongoDB + MQTT bridge + Socket.IO).
// Live mode is ON when VITE_API_URL is set (see .env). Without it (e.g. the GitHub Pages build)
// the app falls back to the in-browser simulation, exactly as before.
import axios from 'axios'
import { io } from 'socket.io-client'

export const API_URL = import.meta.env.VITE_API_URL || ''
export const USE_MOCK = !API_URL

export const api = axios.create({ baseURL: `${API_URL}/api`, timeout: 8000 })
api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem('spms.token')
  if (token) cfg.headers.Authorization = `Bearer ${token}`
  return cfg
})

let socket
export function getSocket() {
  if (USE_MOCK) return null
  if (!socket) socket = io(API_URL, { transports: ['websocket', 'polling'] })
  return socket
}
