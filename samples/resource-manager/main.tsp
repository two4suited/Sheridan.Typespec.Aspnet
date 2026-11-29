// A large spec in the shape of an Azure Resource Manager one, with its common types written here:
// versions, templated resource operations, parents, long-running operations and shared errors.
import "@typespec/http";
import "@typespec/versioning";
import "sheridan-typespec-aspnet";

using Http;
using Versioning;

@service(#{ title: "Contoso Resource Provider" })
@versioned(Versions)
@useAuth(OAuth2Auth<[Flow]>)
namespace Contoso.Management;

enum Versions {
  v2024_01_01: "2024-01-01",
  v2025_01_01_preview: "2025-01-01-preview",
}

model Flow {
  type: OAuth2FlowType.implicit;
  authorizationUrl: "https://login.example.com/authorize";
  scopes: ["user_impersonation"];
}

namespace CommonTypes {
  union ResourceProvisioningState {
    string,
    Succeeded: "Succeeded",
    Failed: "Failed",
    Canceled: "Canceled",
  }

  union ProvisioningState {
    ResourceProvisioningState,
    Accepted: "Accepted",
    Provisioning: "Provisioning",
    Deleting: "Deleting",
    string,
  }

  union CreatedByType {
    string,
    User: "User",
    Application: "Application",
    ManagedIdentity: "ManagedIdentity",
    Key: "Key",
  }

  model SystemData {
    createdBy?: string;
    createdByType?: CreatedByType;
    createdAt?: utcDateTime;
    lastModifiedBy?: string;
    lastModifiedByType?: CreatedByType;
    lastModifiedAt?: utcDateTime;
  }

  model Resource {
    @visibility(Lifecycle.Read) id?: string;
    @visibility(Lifecycle.Read) name?: string;
    @visibility(Lifecycle.Read) type?: string;
    @visibility(Lifecycle.Read) systemData?: SystemData;
  }

  model TrackedResource<Properties extends Reflection.Model> extends Resource {
    @visibility(Lifecycle.Read, Lifecycle.Create) location: string;
    tags?: Record<string>;
    properties?: Properties;
  }

  model ProxyResource<Properties extends Reflection.Model> extends Resource {
    properties?: Properties;
  }

  model TagsUpdate {
    tags?: Record<string>;
  }

  model ErrorAdditionalInfo {
    @visibility(Lifecycle.Read) type?: string;
    @visibility(Lifecycle.Read) info?: unknown;
  }

  model ErrorDetail {
    code?: string;
    message?: string;
    target?: string;
    details?: ErrorDetail[];
    additionalInfo?: ErrorAdditionalInfo[];
  }

  @error
  model ErrorResponse {
    @statusCode
    @minValue(400)
    @maxValue(599)
    status: int32;

    error?: ErrorDetail;
  }

  model ResourceListResult<T> {
    @pageItems value: T[];
    @nextLink nextLink?: url;
  }

  model ApiVersion {
    @query("api-version") apiVersion: Versions;
  }

  model SubscriptionScope {
    ...ApiVersion;
    @path @format("uuid") subscriptionId: string;
  }

  model GroupScope {
    ...SubscriptionScope;

    @path
    @minLength(1)
    @maxLength(90)
    resourceGroupName: string;
  }

  model AsyncAccepted {
    ...AcceptedResponse;
    @header("Location") location: string;
    @header("Retry-After") retryAfter?: int32;
  }

  model AsyncCreated<T> {
    ...CreatedResponse;
    @header("Azure-AsyncOperation") asyncOperation: string;
    @body resource: T;
  }

  /** The operations of a resource kept in a resource group. */
  interface GroupResource<
    Item extends Reflection.Model,
    Patch extends Reflection.Model,
    Name extends Reflection.Model
  > {
    @get get(...GroupScope, ...Name): Item | ErrorResponse;

    @put createOrUpdate(...GroupScope, ...Name, @body resource: Item):
      | Item
      | AsyncCreated<Item>
      | ErrorResponse;

    @patch update(
      ...GroupScope,
      ...Name,
      @header contentType: "application/merge-patch+json",
      @body properties: MergePatchUpdate<Patch>,
    ): Item | AsyncAccepted | ErrorResponse;

    @delete delete(...GroupScope, ...Name):
      | OkResponse
      | AsyncAccepted
      | NoContentResponse
      | ErrorResponse;

    @list @get listByResourceGroup(...GroupScope): ResourceListResult<Item> | ErrorResponse;
  }

  /** The operations of a resource kept under another. */
  interface ChildResource<
    Item extends Reflection.Model,
    Parent extends Reflection.Model,
    Name extends Reflection.Model
  > {
    @get get(...GroupScope, ...Parent, ...Name): Item | ErrorResponse;
    @put createOrUpdate(...GroupScope, ...Parent, ...Name, @body resource: Item):
      | Item
      | ErrorResponse;
    @delete delete(...GroupScope, ...Parent, ...Name):
      | OkResponse
      | NoContentResponse
      | ErrorResponse;
    @list @get listByParent(...GroupScope, ...Parent): ResourceListResult<Item> | ErrorResponse;
  }
}

using CommonTypes;

alias GroupPath = "/subscriptions/{subscriptionId}/resourceGroups/{resourceGroupName}/providers/Contoso.Management";

model FactoryName {
  @path @pattern("^[a-zA-Z0-9-]{3,24}$") factoryName: string;
}

model LineName {
  @path lineName: string;
}

model MachineName {
  @path machineName: string;
}

model WarehouseName {
  @path warehouseName: string;
}

model Sku {
  name: string;
  tier?: "Basic" | "Standard" | "Premium" | string;
  capacity?: int32;
}

model FactoryProperties {
  @visibility(Lifecycle.Read) provisioningState?: ProvisioningState;
  description?: string;
  @minValue(0) capacity?: int32;
  settings?: Record<unknown>[];
  @added(Versions.v2025_01_01_preview) region?: string;
}

model Factory is TrackedResource<FactoryProperties> {
  sku?: Sku;
}

model LineProperties {
  @visibility(Lifecycle.Read) provisioningState?: ProvisioningState;
  speed?: float64;
  shifts?: {
    start: plainTime;
    length: duration;
  }[];
}

model Line is ProxyResource<LineProperties>;

@discriminator("kind")
model MachineProperties {
  kind: string;
  @visibility(Lifecycle.Read) provisioningState?: ProvisioningState;
}

model Press extends MachineProperties {
  kind: "press";
  force: decimal;
}

model Robot extends MachineProperties {
  kind: "robot";
  axes: int8;
}

model Machine is ProxyResource<MachineProperties>;

model WarehouseProperties {
  @visibility(Lifecycle.Read) provisioningState?: ProvisioningState;
  area?: int64;
  opened?: plainDate;
}

model Warehouse is TrackedResource<WarehouseProperties>;

@route(GroupPath)
namespace Resources {
  @route("/factories")
  interface Factories extends GroupResource<Factory, TagsUpdate, FactoryName> {
    @route("/{factoryName}/start")
    @post
    start(...GroupScope, ...FactoryName): AsyncAccepted | NoContentResponse | ErrorResponse;
  }

  @route("/factories/{factoryName}/lines")
  interface Lines extends ChildResource<Line, FactoryName, LineName> {}

  @route("/factories/{factoryName}/machines")
  interface Machines extends ChildResource<Machine, FactoryName, MachineName> {}

  @route("/warehouses")
  interface Warehouses extends GroupResource<Warehouse, TagsUpdate, WarehouseName> {}
}

model OperationDisplay {
  provider?: string;
  resource?: string;
  operation?: string;
}

model Operation {
  name?: string;
  isDataAction?: boolean;
  display?: OperationDisplay;
}

@route("/providers/Contoso.Management/operations")
interface Operations {
  @list @get list(...ApiVersion): ResourceListResult<Operation> | ErrorResponse;
}
