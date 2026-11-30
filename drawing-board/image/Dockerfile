# Match the compiled Foundation's .ruby-version.
ARG RUBY_VERSION=4.0.10
FROM ghcr.io/rails/devcontainer/images/ruby:$RUBY_VERSION@sha256:e2833c30003e96c81b35c7eefa48bc34f50f4002790d76ffae5e80f33348b34f

LABEL org.opencontainers.image.source="https://github.com/firstdraft/drawing-board"
LABEL org.opencontainers.image.description="First Draft Drawing Board development environment"

USER root
RUN install -d -m 0755 /etc/ssh/sshd_config.d && \
    printf '%s\n' \
      'AuthenticationMethods publickey' \
      'PermitRootLogin no' \
      'PasswordAuthentication no' \
      'KbdInteractiveAuthentication no' \
      'PubkeyAuthentication yes' \
      > /etc/ssh/sshd_config.d/99-foundation.conf

USER vscode

CMD ["sleep", "infinity"]

# The Rails image installs Ruby through mise, whose activation normally happens
# only in interactive shells. Lifecycle commands are noninteractive, so expose
# both mise and its shims at the image level; the Node feature prepends its own
# pinned bin directory while preserving this path.
ENV PATH="/home/vscode/.local/bin:/home/vscode/.local/share/mise/shims:${PATH}"

# Ensure binding is always 0.0.0.0
# Binds the server to all IP addresses of the container, so it can be accessed from outside the container.
ENV BINDING="0.0.0.0"
