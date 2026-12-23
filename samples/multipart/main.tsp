// A form of several parts: a value of each kind, files, and parts that repeat. Compiled so that the
// .NET tests in test/dotnet/multipart.Tests can post to it.
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

@service
@useAuth(NoAuth)
namespace Multipart;

enum Kind {
  photo,
  scan,
}

model Meta {
  @maxLength(10)
  title: string;

  pages: int32;
}

@maxLength(4)
scalar Code extends string;

@minValue(1)
@maxValue(5)
scalar Level extends int32;

model Circle {
  shape: "circle";

  @maxLength(3)
  label: string;
}

model Square {
  shape: "square";

  @maxLength(3)
  label: string;
}

model Tag {
  @maxLength(3)
  name: string;
}

model Png extends File<"image/png"> {}

@encode("seconds", int32)
scalar Seconds extends duration;

@encode(string)
scalar TextByte extends uint8;

@encode("base64url")
scalar UrlBytes extends bytes;

@encode("base64")
scalar PaddedBytes extends bytes;

model Summary {
  name: string;
  count: int32;
  kind: Kind;
  title: string;

  /** The size of the picture, which is read from its stream. */
  pictureSize: int64;

  tags: string[];
  notes: string[];

  /** What the optional parts held, in a word. */
  optional: string;

  /** The code, level and mode of the optional parts, in a word. */
  checked: string;

  /** The numbers of a part that holds a list of small ones. */
  small: uint8[];

  /** The numbers of the parts that hold lists of such lists, and dictionaries of them. */
  grids: uint8[][][];

  byName: Record<uint8[]>;

  /** The seconds of a part encoded as such, or -1. */
  waited: int32;

  /** The seconds of the parts that hold lists and dictionaries of them. */
  waits: int32[];

  /** The numbers of the parts that hold them as text. */
  digits: int32[];

  /** The bytes of a part that is text in base64url. */
  token: uint8[];

  /** The bytes of the parts that are text in base64url, and then of one in base64. */
  tokens: uint8[][];
}

@route("/uploads")
interface Uploads {
  /** Takes a form of parts. */
  @post
  create(
    @header contentType: "multipart/form-data",
    @multipartBody parts: {
      name: HttpPart<string>;
      count: HttpPart<int32>;
      kind: HttpPart<Kind>;
      meta: HttpPart<Meta>;
      picture: HttpPart<Png>;
      tags?: HttpPart<string>[];
      notes?: HttpPart<File>[];
      extra?: HttpPart<string>;
      wait?: HttpPart<Seconds>;
      code?: HttpPart<Code>;
      level?: HttpPart<Level>;
      mode?: HttpPart<"fast">;
      size?: HttpPart<42>;
      figure?: HttpPart<Circle | Square>;
      labels?: HttpPart<Tag[]>;
      small?: HttpPart<uint8[]>;
      grids?: HttpPart<uint8[][]>[];
      byName?: HttpPart<Record<uint8[]>>;
      waits?: HttpPart<Seconds[]>;
      waitsByName?: HttpPart<Record<(Seconds | null)[]>>[];
      digits?: HttpPart<TextByte[]>;
      token?: HttpPart<UrlBytes>;
      tokens?: HttpPart<UrlBytes>[];
      padded?: HttpPart<PaddedBytes>;
    },
  ): {
    @statusCode _: 201;
    @body body: Summary;
  };
}
