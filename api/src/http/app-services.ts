import { AuthService } from '../services/auth-service'
import { TicketService } from '../services/ticket-service'
import { AttachmentService } from '../services/attachment-service'
import { StatsService } from '../services/stats-service'
import { HealthService } from '../services/health-service'
import { SuggestionService } from '../services/suggestion-service'

export type AppServices = {
  auth: AuthService
  tickets: TicketService
  attachments: AttachmentService
  suggestions: SuggestionService
  stats: StatsService
  health: HealthService
}
