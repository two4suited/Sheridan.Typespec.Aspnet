// Specs that made other C# server emitters fail, each named after the microsoft/typespec issue that
// reports it. test/regressions.test.ts says what each must generate.
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;

@service
@useAuth(NoAuth)
namespace Regressions;

// 12618: a new project must build as it is, with mock data. Every sample is built that way.
model Widget {
  @visibility(Lifecycle.Read) id: string;
  weight: int32;
  color: "red" | "blue";
}

@route("/widgets")
interface Widgets {
  @get list(): Widget[];
  @post create(...Widget): Widget;
}

// 12366: an update returns its model, and a list the type it declares.
model Foo {
  @key @visibility(Lifecycle.Read) name: string;
  rule?: string;
}

model ListResult<T> {
  @pageItems value: T[];
  @nextLink nextLink?: url;
}

interface Resources<T extends Reflection.Model> {
  @patch update(
    @path name: string,
    @header contentType: "application/merge-patch+json",
    @body body: MergePatchUpdate<T>,
  ): T;
  @list @get listByParent(@path parent: string): ListResult<T>;
}

@route("/foos")
interface Foos extends Resources<Foo> {}

// 12365: a value of any type is read as it is sent, and only such a value.
model ErrorAdditionalInfo {
  @visibility(Lifecycle.Read) type?: string;
  @visibility(Lifecycle.Read) info?: unknown;
}

@route("/errors")
@get
op additionalInfo(): ErrorAdditionalInfo[];

// 12367: an open union keeps the values of the unions it holds.
union ResourceProvisioningState {
  string,
  Succeeded: "Succeeded",
  Failed: "Failed",
  Canceled: "Canceled",
}

union ProvisioningState {
  Accepted: "Accepted",
  Creating: "Creating",
  Updating: "Updating",
  Deleting: "Deleting",
  ResourceProvisioningState,
  string,
}

model Provisioned {
  state: ProvisioningState;
}

@route("/provisioned")
@get
op provisioned(): Provisioned;

// 11733: dictionaries of any value, also inside lists and dictionaries.
model DatasetRow is Record<unknown>;

model Dataset {
  rows: DatasetRow[];
  nested: DatasetRow[][];
  named: Record<DatasetRow>;
  direct: Record<unknown>;
  alone: DatasetRow;
}

@route("/rows")
@get
op rows(): Dataset;

// 11448: models written without a name are named after their use, not numbered.
model Accepted<T> {
  ...AcceptedResponse;
  @header("Location") location: string;
  @header("Retry-After") retryAfter?: int32;
  @body body: T;
}

@route("/operations")
interface Operations {
  @post start(
    @body body: {
      reason: string;
    },
  ): Accepted<{
    state: ProvisioningState;
  }>;
  @get check(): {
    result: {
      done: boolean;
    };
  };
}

// 11446: nothing generated refers to a namespace that is not generated, even for an empty model.
model Empty {}

model Holder {
  empty: Empty;
}

@route("/empty")
@get
op empty(): Holder;
