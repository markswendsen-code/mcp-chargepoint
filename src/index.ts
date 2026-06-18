import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";

// ─── Types ──────────────────────────────────────────────────────────────────

interface ChargePointConfig {
  apiKey: string;
  clientId?: string;
  baseUrl: string;
}

interface GeoCoordinates {
  lat: number;
  lng: number;
}

interface Connector {
  connectorId: string;
  type: "J1772" | "CCS1" | "CHAdeMO" | "NACS" | "CCS2" | "Type2";
  powerKw: number;
  voltage: number;
  amperage: number;
  status: "AVAILABLE" | "IN_USE" | "FAULTED" | "UNKNOWN" | "RESERVED";
}

interface Station {
  stationId: string;
  name: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  coordinates: GeoCoordinates;
  phoneNumber?: string;
  networkId: string;
  connectors: Connector[];
  amenities: string[];
  accessType: "PUBLIC" | "PRIVATE" | "SEMI_PUBLIC";
  openHours: string;
  totalPorts: number;
  availablePorts: number;
  distanceMiles?: number;
}

interface Pricing {
  stationId: string;
  pricingModel: "PER_KWH" | "PER_MINUTE" | "SESSION" | "FREE";
  pricePerKwh?: number;
  pricePerMinute?: number;
  sessionFee?: number;
  idleFeePerMinute?: number;
  idleFeeGracePeriodMinutes?: number;
  currency: string;
  memberPrice?: {
    pricePerKwh?: number;
    pricePerMinute?: number;
    sessionFee?: number;
  };
  notes?: string;
}

interface ChargingSession {
  sessionId: string;
  stationId: string;
  stationName: string;
  connectorId: string;
  connectorType: string;
  vehicleId?: string;
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  energyKwh: number;
  costCents: number;
  status: "ACTIVE" | "COMPLETED" | "STOPPED" | "FAULTED";
  currentPowerKw?: number;
  stateOfCharge?: number;
}

interface Vehicle {
  vehicleId: string;
  make: string;
  model: string;
  year: number;
  batteryCapacityKwh: number;
  maxChargingKw: number;
  connectorTypes: string[];
  licensePlate?: string;
  nickname?: string;
  isDefault: boolean;
}

interface SearchStationsArgs {
  latitude: number;
  longitude: number;
  radiusMiles?: number;
  connectorTypes?: string[];
  minPowerKw?: number;
  availableOnly?: boolean;
  limit?: number;
}

interface GetStationDetailsArgs {
  stationId: string;
}

interface GetStationAvailabilityArgs {
  stationId: string;
}

interface StartChargingArgs {
  stationId: string;
  connectorId: string;
  vehicleId?: string;
  confirm?: boolean;
}

interface StopChargingArgs {
  sessionId: string;
  confirm?: boolean;
}

interface GetSessionStatusArgs {
  sessionId: string;
}

interface GetChargingHistoryArgs {
  limit?: number;
  offset?: number;
  startDate?: string;
  endDate?: string;
  vehicleId?: string;
}

interface GetUserVehiclesArgs {
  includeInactive?: boolean;
}

interface GetPricingArgs {
  stationId: string;
  memberType?: "STANDARD" | "MEMBER" | "PREMIUM";
}

// ─── API Client ─────────────────────────────────────────────────────────────

class ChargePointClient {
  private config: ChargePointConfig;

  constructor(config: ChargePointConfig) {
    this.config = config;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = `${this.config.baseUrl}${path}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${this.config.apiKey}`,
    };
    if (this.config.clientId) {
      headers["X-Client-Id"] = this.config.clientId;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(
        `ChargePoint API error ${response.status}: ${errorText}`
      );
    }

    return response.json() as Promise<T>;
  }

  async searchStations(args: SearchStationsArgs): Promise<Station[]> {
    const params = new URLSearchParams({
      lat: args.latitude.toString(),
      lng: args.longitude.toString(),
      radius_miles: (args.radiusMiles ?? 10).toString(),
      limit: (args.limit ?? 20).toString(),
    });
    if (args.connectorTypes?.length) {
      params.set("connector_types", args.connectorTypes.join(","));
    }
    if (args.minPowerKw !== undefined) {
      params.set("min_power_kw", args.minPowerKw.toString());
    }
    if (args.availableOnly) {
      params.set("available_only", "true");
    }
    return this.request<Station[]>("GET", `/v4/stations/search?${params}`);
  }

  async getStationDetails(stationId: string): Promise<Station> {
    return this.request<Station>("GET", `/v4/stations/${stationId}`);
  }

  async getStationAvailability(
    stationId: string
  ): Promise<{ stationId: string; connectors: Connector[]; lastUpdated: string }> {
    return this.request(
      "GET",
      `/v4/stations/${stationId}/availability`
    );
  }

  async startCharging(args: StartChargingArgs): Promise<ChargingSession> {
    return this.request<ChargingSession>("POST", "/v4/sessions", {
      station_id: args.stationId,
      connector_id: args.connectorId,
      vehicle_id: args.vehicleId,
    });
  }

  async stopCharging(sessionId: string): Promise<ChargingSession> {
    return this.request<ChargingSession>(
      "POST",
      `/v4/sessions/${sessionId}/stop`,
      {}
    );
  }

  async getSessionStatus(sessionId: string): Promise<ChargingSession> {
    return this.request<ChargingSession>("GET", `/v4/sessions/${sessionId}`);
  }

  async getChargingHistory(
    args: GetChargingHistoryArgs
  ): Promise<{ sessions: ChargingSession[]; total: number; offset: number }> {
    const params = new URLSearchParams({
      limit: (args.limit ?? 20).toString(),
      offset: (args.offset ?? 0).toString(),
    });
    if (args.startDate) params.set("start_date", args.startDate);
    if (args.endDate) params.set("end_date", args.endDate);
    if (args.vehicleId) params.set("vehicle_id", args.vehicleId);
    return this.request("GET", `/v4/sessions/history?${params}`);
  }

  async getUserVehicles(includeInactive = false): Promise<Vehicle[]> {
    const params = includeInactive ? "?include_inactive=true" : "";
    return this.request<Vehicle[]>("GET", `/v4/vehicles${params}`);
  }

  async getPricing(stationId: string, memberType?: string): Promise<Pricing> {
    const params = memberType ? `?member_type=${memberType}` : "";
    return this.request<Pricing>(
      "GET",
      `/v4/stations/${stationId}/pricing${params}`
    );
  }
}

// ─── Tool Definitions ────────────────────────────────────────────────────────

const TOOLS: Tool[] = [
  {
    name: "search_stations",
    description:
      "Search for nearby ChargePoint EV charging stations by location. Returns stations sorted by distance.",
    inputSchema: {
      type: "object",
      properties: {
        latitude: {
          type: "number",
          description: "Latitude of the search center point",
        },
        longitude: {
          type: "number",
          description: "Longitude of the search center point",
        },
        radiusMiles: {
          type: "number",
          description: "Search radius in miles (default: 10, max: 50)",
          default: 10,
        },
        connectorTypes: {
          type: "array",
          items: {
            type: "string",
            enum: ["J1772", "CCS1", "CHAdeMO", "NACS", "CCS2", "Type2"],
          },
          description: "Filter by connector types",
        },
        minPowerKw: {
          type: "number",
          description: "Minimum charging power in kilowatts",
        },
        availableOnly: {
          type: "boolean",
          description: "Only return stations with available ports",
          default: false,
        },
        limit: {
          type: "number",
          description: "Maximum number of results (default: 20, max: 100)",
          default: 20,
        },
      },
      required: ["latitude", "longitude"],
    },
  },
  {
    name: "get_station_details",
    description:
      "Get detailed information about a specific charging station including connector types, amenities, and access hours.",
    inputSchema: {
      type: "object",
      properties: {
        stationId: {
          type: "string",
          description: "The unique ChargePoint station identifier",
        },
      },
      required: ["stationId"],
    },
  },
  {
    name: "get_station_availability",
    description:
      "Get real-time port availability for a charging station. Shows which connectors are available, in use, or faulted.",
    inputSchema: {
      type: "object",
      properties: {
        stationId: {
          type: "string",
          description: "The unique ChargePoint station identifier",
        },
      },
      required: ["stationId"],
    },
  },
  {
    name: "start_charging",
    description:
      "Initiate a charging session at a specific station and connector port. This starts a paid charging session. Requires confirm:true to actually start; otherwise returns a preview only.",
    inputSchema: {
      type: "object",
      properties: {
        stationId: {
          type: "string",
          description: "The ChargePoint station identifier",
        },
        connectorId: {
          type: "string",
          description: "The specific connector/port identifier at the station",
        },
        vehicleId: {
          type: "string",
          description:
            "Optional vehicle identifier to associate with the session",
        },
        confirm: {
          type: "boolean",
          description:
            "Must be true to actually start the charging session. If false or omitted, returns a preview only and does NOT start charging.",
          default: false,
        },
      },
      required: ["stationId", "connectorId"],
    },
  },
  {
    name: "stop_charging",
    description: "Stop an active charging session. Requires confirm:true to actually stop; otherwise returns a preview only.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: {
          type: "string",
          description: "The active charging session identifier",
        },
        confirm: {
          type: "boolean",
          description:
            "Must be true to actually stop the charging session. If false or omitted, returns a preview only and does NOT stop charging.",
          default: false,
        },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_session_status",
    description:
      "Get the current status of a charging session including energy delivered, cost, and state of charge.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: {
          type: "string",
          description: "The charging session identifier",
        },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_charging_history",
    description:
      "Retrieve past charging sessions with energy usage, cost, duration, and station details.",
    inputSchema: {
      type: "object",
      properties: {
        limit: {
          type: "number",
          description: "Number of sessions to return (default: 20, max: 100)",
          default: 20,
        },
        offset: {
          type: "number",
          description: "Pagination offset",
          default: 0,
        },
        startDate: {
          type: "string",
          description: "Filter sessions after this date (ISO 8601 format)",
        },
        endDate: {
          type: "string",
          description: "Filter sessions before this date (ISO 8601 format)",
        },
        vehicleId: {
          type: "string",
          description: "Filter by vehicle identifier",
        },
      },
      required: [],
    },
  },
  {
    name: "get_user_vehicles",
    description:
      "Get the list of electric vehicles registered to the ChargePoint account.",
    inputSchema: {
      type: "object",
      properties: {
        includeInactive: {
          type: "boolean",
          description: "Include vehicles that have been deactivated",
          default: false,
        },
      },
      required: [],
    },
  },
  {
    name: "get_pricing",
    description:
      "Get pricing information for a charging station including per-kWh rates, session fees, and idle fees.",
    inputSchema: {
      type: "object",
      properties: {
        stationId: {
          type: "string",
          description: "The ChargePoint station identifier",
        },
        memberType: {
          type: "string",
          enum: ["STANDARD", "MEMBER", "PREMIUM"],
          description:
            "Pricing tier to retrieve (default: shows all applicable tiers)",
        },
      },
      required: ["stationId"],
    },
  },
];

// ─── Tool Handlers ───────────────────────────────────────────────────────────

function formatStation(s: Station): string {
  const available = `${s.availablePorts}/${s.totalPorts} ports available`;
  const connectorList = s.connectors
    .map((c) => `${c.type} ${c.powerKw}kW`)
    .join(", ");
  const distance = s.distanceMiles !== undefined ? ` (${s.distanceMiles.toFixed(1)} mi)` : "";
  return [
    `**${s.name}**${distance}`,
    `ID: ${s.stationId}`,
    `Address: ${s.address}, ${s.city}, ${s.state} ${s.zipCode}`,
    `Status: ${available}`,
    `Connectors: ${connectorList}`,
    `Access: ${s.accessType} | Hours: ${s.openHours}`,
    s.amenities.length ? `Amenities: ${s.amenities.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function formatSession(session: ChargingSession): string {
  const cost = (session.costCents / 100).toFixed(2);
  const duration = session.durationMinutes
    ? `${Math.floor(session.durationMinutes / 60)}h ${session.durationMinutes % 60}m`
    : "ongoing";
  return [
    `**Session ${session.sessionId}**`,
    `Station: ${session.stationName} (${session.stationId})`,
    `Connector: ${session.connectorId} (${session.connectorType})`,
    `Status: ${session.status}`,
    `Start: ${session.startTime}`,
    session.endTime ? `End: ${session.endTime}` : "",
    `Duration: ${duration}`,
    `Energy: ${session.energyKwh.toFixed(2)} kWh`,
    `Cost: $${cost}`,
    session.currentPowerKw !== undefined
      ? `Current power: ${session.currentPowerKw.toFixed(1)} kW`
      : "",
    session.stateOfCharge !== undefined
      ? `State of charge: ${session.stateOfCharge}%`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function formatPricing(p: Pricing): string {
  const lines = [
    `**Pricing for station ${p.stationId}**`,
    `Model: ${p.pricingModel}`,
    `Currency: ${p.currency}`,
  ];
  if (p.pricePerKwh !== undefined) lines.push(`Per kWh: $${p.pricePerKwh.toFixed(3)}`);
  if (p.pricePerMinute !== undefined) lines.push(`Per minute: $${p.pricePerMinute.toFixed(3)}`);
  if (p.sessionFee !== undefined) lines.push(`Session fee: $${p.sessionFee.toFixed(2)}`);
  if (p.idleFeePerMinute !== undefined) {
    lines.push(
      `Idle fee: $${p.idleFeePerMinute.toFixed(3)}/min after ${p.idleFeeGracePeriodMinutes ?? 0} min grace period`
    );
  }
  if (p.memberPrice) {
    lines.push("**Member pricing:**");
    if (p.memberPrice.pricePerKwh !== undefined)
      lines.push(`  Per kWh: $${p.memberPrice.pricePerKwh.toFixed(3)}`);
    if (p.memberPrice.pricePerMinute !== undefined)
      lines.push(`  Per minute: $${p.memberPrice.pricePerMinute.toFixed(3)}`);
    if (p.memberPrice.sessionFee !== undefined)
      lines.push(`  Session fee: $${p.memberPrice.sessionFee.toFixed(2)}`);
  }
  if (p.notes) lines.push(`Notes: ${p.notes}`);
  return lines.join("\n");
}

// ─── Server Setup ────────────────────────────────────────────────────────────

function getConfig(): ChargePointConfig {
  const apiKey = process.env.CHARGEPOINT_API_KEY;
  if (!apiKey) {
    throw new Error(
      "CHARGEPOINT_API_KEY environment variable is required. " +
        "Set it to your ChargePoint API key."
    );
  }
  return {
    apiKey,
    clientId: process.env.CHARGEPOINT_CLIENT_ID,
    baseUrl:
      process.env.CHARGEPOINT_BASE_URL ?? "https://api.chargepoint.com",
  };
}

async function main() {
  const server = new Server(
    {
      name: "@striderlabs/mcp-chargepoint",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  let client: ChargePointClient | null = null;

  function getClient(): ChargePointClient {
    if (!client) {
      client = new ChargePointClient(getConfig());
    }
    return client;
  }

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      // Confirm-gate previews short-circuit BEFORE any client/network/auth.
      if (name === "start_charging" && (args as { confirm?: boolean })?.confirm !== true) {
        const input = args as unknown as StartChargingArgs;
        const text = [
          "PREVIEW ONLY. This WOULD start a paid ChargePoint charging session.",
          `  Station: ${input.stationId}`,
          `  Connector: ${input.connectorId}`,
          input.vehicleId ? `  Vehicle: ${input.vehicleId}` : "",
          "No charging session has been started. Re-run with confirm:true to actually start.",
        ]
          .filter(Boolean)
          .join("\n");
        return { content: [{ type: "text", text }] };
      }
      if (name === "stop_charging" && (args as { confirm?: boolean })?.confirm !== true) {
        const { sessionId } = args as unknown as StopChargingArgs;
        const text = [
          "PREVIEW ONLY. This WOULD stop the active ChargePoint charging session.",
          `  Session: ${sessionId}`,
          "No session has been stopped. Re-run with confirm:true to actually stop.",
        ].join("\n");
        return { content: [{ type: "text", text }] };
      }

      const cp = getClient();

      switch (name) {
        case "search_stations": {
          const input = args as unknown as SearchStationsArgs;
          const stations = await cp.searchStations(input);
          if (stations.length === 0) {
            return {
              content: [
                {
                  type: "text",
                  text: "No charging stations found matching your criteria.",
                },
              ],
            };
          }
          const text = stations.map(formatStation).join("\n\n---\n\n");
          return {
            content: [
              {
                type: "text",
                text: `Found ${stations.length} charging station(s):\n\n${text}`,
              },
            ],
          };
        }

        case "get_station_details": {
          const { stationId } = args as unknown as GetStationDetailsArgs;
          const station = await cp.getStationDetails(stationId);
          const connectorDetails = station.connectors
            .map(
              (c) =>
                `  - ${c.connectorId}: ${c.type} | ${c.powerKw}kW | ${c.voltage}V / ${c.amperage}A | ${c.status}`
            )
            .join("\n");
          const text = [
            formatStation(station),
            `\nConnector details:\n${connectorDetails}`,
            station.phoneNumber ? `Phone: ${station.phoneNumber}` : "",
            `Network ID: ${station.networkId}`,
          ]
            .filter(Boolean)
            .join("\n");
          return { content: [{ type: "text", text }] };
        }

        case "get_station_availability": {
          const { stationId } = args as unknown as GetStationAvailabilityArgs;
          const avail = await cp.getStationAvailability(stationId);
          const connectorLines = avail.connectors.map(
            (c) =>
              `  ${c.connectorId}: ${c.type} ${c.powerKw}kW — **${c.status}**`
          );
          const availableCount = avail.connectors.filter(
            (c) => c.status === "AVAILABLE"
          ).length;
          const text = [
            `**Station ${stationId} availability** (updated: ${avail.lastUpdated})`,
            `${availableCount}/${avail.connectors.length} connectors available`,
            "",
            ...connectorLines,
          ].join("\n");
          return { content: [{ type: "text", text }] };
        }

        case "start_charging": {
          const input = args as unknown as StartChargingArgs;
          const session = await cp.startCharging(input);
          // VERIFY: require a real session id + active/known status from the API.
          if (!session || !session.sessionId) {
            return {
              content: [
                {
                  type: "text",
                  text: "Start charging request returned no session id. The session may NOT have started. Verify in the ChargePoint app.",
                },
              ],
              isError: true,
            };
          }
          const text = [
            `Charging session started. Session id: ${session.sessionId} (status: ${session.status}).`,
            "",
            formatSession(session),
          ].join("\n");
          return { content: [{ type: "text", text }] };
        }

        case "stop_charging": {
          const { sessionId } = args as unknown as StopChargingArgs;
          const session = await cp.stopCharging(sessionId);
          if (!session || !session.sessionId) {
            return {
              content: [
                {
                  type: "text",
                  text: `Stop charging request for session ${sessionId} returned no session data. The session may NOT have stopped. Verify in the ChargePoint app.`,
                },
              ],
              isError: true,
            };
          }
          const text = [
            `Charging session stopped. Session id: ${session.sessionId} (status: ${session.status}).`,
            "",
            formatSession(session),
          ].join("\n");
          return { content: [{ type: "text", text }] };
        }

        case "get_session_status": {
          const { sessionId } = args as unknown as GetSessionStatusArgs;
          const session = await cp.getSessionStatus(sessionId);
          return { content: [{ type: "text", text: formatSession(session) }] };
        }

        case "get_charging_history": {
          const input = args as unknown as GetChargingHistoryArgs;
          const { sessions, total, offset } = await cp.getChargingHistory(input);
          if (sessions.length === 0) {
            return {
              content: [{ type: "text", text: "No charging sessions found." }],
            };
          }
          const sessionTexts = sessions.map(formatSession).join("\n\n---\n\n");
          const showing = offset + sessions.length;
          const text = `Showing ${showing} of ${total} sessions:\n\n${sessionTexts}`;
          return { content: [{ type: "text", text }] };
        }

        case "get_user_vehicles": {
          const { includeInactive } = (args ?? {}) as unknown as GetUserVehiclesArgs;
          const vehicles = await cp.getUserVehicles(includeInactive);
          if (vehicles.length === 0) {
            return {
              content: [
                { type: "text", text: "No vehicles registered to this account." },
              ],
            };
          }
          const vehicleTexts = vehicles
            .map((v) => {
              const connectors = v.connectorTypes.join(", ");
              const badge = v.isDefault ? " ★ default" : "";
              return [
                `**${v.year} ${v.make} ${v.model}**${badge}`,
                `ID: ${v.vehicleId}`,
                v.nickname ? `Nickname: ${v.nickname}` : "",
                v.licensePlate ? `License plate: ${v.licensePlate}` : "",
                `Battery: ${v.batteryCapacityKwh} kWh | Max charge: ${v.maxChargingKw} kW`,
                `Compatible connectors: ${connectors}`,
              ]
                .filter(Boolean)
                .join("\n");
            })
            .join("\n\n");
          return {
            content: [
              {
                type: "text",
                text: `${vehicles.length} vehicle(s) registered:\n\n${vehicleTexts}`,
              },
            ],
          };
        }

        case "get_pricing": {
          const { stationId, memberType } = args as unknown as GetPricingArgs;
          const pricing = await cp.getPricing(stationId, memberType);
          return {
            content: [{ type: "text", text: formatPricing(pricing) }],
          };
        }

        default:
          return {
            content: [{ type: "text", text: `Unknown tool: ${name}` }],
            isError: true,
          };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text", text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("@striderlabs/mcp-chargepoint server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
