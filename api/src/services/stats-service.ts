import { CountRow, StatsRepository } from '../repositories/stats-repository'

function fill(initial: Record<string, number>, rows: CountRow[], nullKey?: string) {
  const result = { ...initial }
  for (const row of rows) {
    result[row.value ?? nullKey ?? ''] = row.count
  }
  return result
}

export class StatsService {
  constructor(private stats: StatsRepository) {}

  async summary() {
    const [statusRows, categoryRows, priorityRows] = await Promise.all([
      this.stats.countByStatus(),
      this.stats.countByCategory(),
      this.stats.countByPriority(),
    ])
    return {
      byStatus: fill({ open: 0, in_progress: 0, resolved: 0 }, statusRows),
      byCategory: fill({ billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 }, categoryRows, 'untriaged'),
      byPriority: fill({ low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }, priorityRows, 'untriaged'),
    }
  }
}
