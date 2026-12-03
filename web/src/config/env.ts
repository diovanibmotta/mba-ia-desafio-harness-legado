// Único lugar do front que lê import.meta.env. scripts/up.sh define VITE_API_URL com a API desta cópia.
export const API_URL: string = import.meta.env.VITE_API_URL || 'http://localhost:4000'
