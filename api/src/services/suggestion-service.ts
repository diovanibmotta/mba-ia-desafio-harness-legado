import { CurrentUser } from '../domain/ticket'
import { HttpError } from '../domain/errors'
import { UserRepository } from '../repositories/user-repository'
import { TicketService } from './ticket-service'

type SuggestReply = (input: { customerName: string; title: string; description: string }) => Promise<string>

export class SuggestionService {
  constructor(
    private tickets: TicketService,
    private users: UserRepository,
    private suggest: SuggestReply,
  ) {}

  async suggestReply(user: CurrentUser, ticketId: string) {
    if (user.role === 'customer') {
      throw new HttpError(403, 'forbidden', 'Só atendentes e admins podem pedir sugestão')
    }
    const ticket = await this.tickets.getById(user, ticketId)
    const customer = await this.users.findById(ticket.customerId)
    const customerName = customer ? customer.name : 'cliente'
    return this.suggest({ customerName, title: ticket.title, description: ticket.description })
  }
}
