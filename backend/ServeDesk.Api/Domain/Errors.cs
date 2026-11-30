namespace ServeDesk.Api.Domain;

/// <summary>A business rule was broken. Mapped to HTTP 400; the message is shown to the user as-is (Turkish).</summary>
public class DomainException(string message) : Exception(message);

/// <summary>Mapped to HTTP 404.</summary>
public class NotFoundException(string message) : Exception(message);
